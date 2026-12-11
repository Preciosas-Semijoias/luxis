import { CartRuleTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule.typeorm.repository'
import { randomUUID, UUID } from 'crypto'
import { ConflictException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { ConfirmOrderDto } from '@/modules/order/application/dtos/order.dto'
import { ConfirmOrderUseCase } from '@/modules/order/application/use-cases/confirm-order.use-case'
import { PreviewOrderConfirmationUseCase } from '@/modules/order/application/use-cases/preview-order-confirmation.use-case'
import { PromotionTypeOrmRepository } from '@/modules/promotion/infra/promotion.typeorm.repository'
import { CreateSaleAdminStrategy } from '@/modules/sale/application/use-cases/create/strategies/create-sale-admin.strategy'
import { CreateSaleStrategyFactory } from '@/modules/sale/application/use-cases/create/strategies/create-sale.strategy.factory'
import { CreateSaleUseCase } from '@/modules/sale/application/use-cases/create/create-sale.use-case'
import { SalePriceCalculatorService } from '@/modules/sale/application/services/sale-price-calculator.service'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { CustomerTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
import { OrderTypeOrmRepository } from '@/shared/infra/persistence/typeorm/order/order.typeorm.repository'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { SaleTypeOrmRepository } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Confirmação consome o limite da promoção, contra um Postgres REAL:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 confirm-order-promotion
 */
const d = pgEnabled ? describe : describe.skip

d('confirmação e limite de unidades da promoção (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let useCase: ConfirmOrderUseCase
  let useCaseCreateSale: CreateSaleUseCase
  let preview: PreviewOrderConfirmationUseCase
  const adminId = randomUUID() as UUID
  const customerId = randomUUID() as UUID
  const batchId = randomUUID() as UUID
  const modelId = randomUUID() as UUID
  const admin = { id: adminId, role: Role.ADMIN } as UserPayload
  const noop = { execute: jest.fn() }
  const BASE = '120.00'
  const PROMO = '80.00'
  let serial = 0

  const target = async (
    unitLimit: number | null,
    over: { endsAt?: string } = {}
  ): Promise<UUID> => {
    const id = randomUUID() as UUID
    const promoId = randomUUID() as UUID
    await ds.query(
      `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by)
       VALUES ($1, 'Promo', 'FIXED_PRICE', '2020-01-01', $2, $3)`,
      [promoId, over.endsAt ?? '2099-01-01', adminId]
    )
    await ds.query(
      `INSERT INTO promotion_targets (id, promotion_id, product_model_id, value, unit_limit)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, promoId, modelId, PROMO, unitLimit]
    )
    return id
  }
  const consumed = async (t: UUID): Promise<number> =>
    (
      await ds.query(
        `SELECT units_consumed FROM promotion_targets WHERE id = $1`,
        [t]
      )
    )[0].units_consumed
  const piece = async (): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1, $2, $3, $4, 10, 100, 'IN_STOCK', '2020-01-01')`,
      [
        id,
        `0126A-AN-MOD-${String(++serial).padStart(3, '0')}`,
        modelId,
        batchId
      ]
    )
    return id
  }
  const order = async (
    targetId: UUID,
    quantity = 1,
    status = 'CONTACTED'
  ): Promise<{ orderId: UUID; itemId: UUID }> => {
    const orderId = randomUUID() as UUID
    const itemId = randomUUID() as UUID
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, items_key, assigned_by, status)
       VALUES ($1, $2, $3, $4, 'FALLBACK_ADMIN', $5)`,
      [
        orderId,
        orderId.slice(0, 6).toUpperCase(),
        customerId,
        orderId.replace(/-/g, ''),
        status
      ]
    )
    await ds.query(
      `INSERT INTO order_items (id, order_id, product_model_id, quantity, unit_price, base_price, promotion_target_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [itemId, orderId, modelId, quantity, PROMO, BASE, targetId]
    )
    return { orderId, itemId }
  }
  const dto = (
    itemId: UUID,
    productIds: UUID[],
    extra: Partial<ConfirmOrderDto> = {}
  ): ConfirmOrderDto =>
    Object.assign(new ConfirmOrderDto(), {
      pieces: [{ itemId, productIds }],
      priceMode: 'CURRENT',
      saleDate: new Date('2026-12-06'),
      paymentMethod: PaymentMethod.PIX,
      numberInstallments: 1,
      installmentsInterval: 0,
      ...extra
    })
  const appliedPrice = async (saleId: string): Promise<number> =>
    Number(
      (
        await ds.query(
          `SELECT applied_price FROM sale_products WHERE sale_id = $1`,
          [saleId]
        )
      )[0].applied_price
    )

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    const categoryId = randomUUID()
    const supplierId = randomUUID()
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Anéis', 'ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1, 'F', '11999999999')`,
      [supplierId]
    )
    await ds.query(
      `INSERT INTO batches (id, arrival_date, supplier_id) VALUES ($1, '2020-01-01', $2)`,
      [batchId, supplierId]
    )
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE')`,
      [adminId, `${adminId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1, 'Cliente', '11987654321')`,
      [customerId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Modelo', $2, 120, 'x', 'modelo')`,
      [modelId, categoryId]
    )
    const products = new ProductTypeOrmRepository(
      ds.getRepository(ProductTypeOrmEntity)
    )
    const sales = new SaleTypeOrmRepository(
      ds.getRepository(SaleTypeOrmEntity),
      ds
    )
    const admins = new CreateSaleAdminStrategy(
      products,
      sales,
      new SalePriceCalculatorService(products),
      new CustomerTypeOrmRepository(ds.getRepository(CustomerTypeOrmEntity))
    )
    const createSale = new CreateSaleUseCase(
      new CreateSaleStrategyFactory(null as never, admins)
    )
    const orders = new OrderTypeOrmRepository(ds)
    const promotions = new PromotionTypeOrmRepository(ds)
    const pricing = {
      currentPrices: async () => new Map([[modelId, BASE]])
    } as never
    useCaseCreateSale = createSale
    useCase = new ConfirmOrderUseCase(
      orders,
      pricing,
      createSale,
      noop as never,
      promotions,
      new CartRuleTypeOrmRepository(ds)
    )
    preview = new PreviewOrderConfirmationUseCase(
      orders,
      pricing,
      promotions,
      new CartRuleTypeOrmRepository(ds)
    )
  })
  afterAll(async () => drop?.())

  it('duas confirmações disputando a última unidade: uma fica no preço promocional, a outra cai para o base', async () => {
    const t = await target(1)
    const a = await order(t)
    const b = await order(t)
    const [pa, pb] = [await piece(), await piece()]
    const results = await Promise.all([
      useCase.execute(admin, a.orderId, dto(a.itemId, [pa])),
      useCase.execute(admin, b.orderId, dto(b.itemId, [pb]))
    ])
    const prices = (
      await Promise.all(results.map((r) => appliedPrice(r.saleId)))
    ).sort((x, y) => x - y)
    expect(prices).toEqual([80, 120])
    expect(await consumed(t)).toBe(1)
  })

  it('duas confirmações do MESMO pedido: uma venda no preço promocional, o contador bate e a outra recebe 409', async () => {
    for (let round = 0; round < 5; round++) {
      const t = await target(3)
      const { orderId, itemId } = await order(t, 3)
      const [a, b] = [
        [await piece(), await piece(), await piece()],
        [await piece(), await piece(), await piece()]
      ]
      const results = await Promise.allSettled([
        useCase.execute(admin, orderId, dto(itemId, a)),
        useCase.execute(admin, orderId, dto(itemId, b))
      ])
      const ok = results.filter(
        (r): r is PromiseFulfilledResult<{ saleId: string }> =>
          r.status === 'fulfilled'
      )
      const lost = results.filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected'
      )
      expect(ok).toHaveLength(1)
      expect(lost).toHaveLength(1)
      expect(lost[0].reason).toBeInstanceOf(ConflictException)
      expect(await appliedPrice(ok[0].value.saleId)).toBe(80)
      // unidades consumidas == unidades vendidas
      expect(await consumed(t)).toBe(3)
      const [{ n }] = await ds.query(
        `SELECT COUNT(*)::int AS n FROM sales WHERE order_id = $1`,
        [orderId]
      )
      expect(n).toBe(1)
    }
  })

  it('base abaixo do promocional: a venda sai no base (nunca acima), consumindo a unidade', async () => {
    const t = await target(2)
    const { orderId, itemId } = await order(t, 1)
    const lowered = {
      currentPrices: async () => new Map([[modelId, '70.00']])
    } as never
    const uc = new ConfirmOrderUseCase(
      new OrderTypeOrmRepository(ds),
      lowered,
      useCaseCreateSale,
      noop as never,
      new PromotionTypeOrmRepository(ds),
      new CartRuleTypeOrmRepository(ds)
    )
    const { saleId } = await uc.execute(
      admin,
      orderId,
      dto(itemId, [await piece()])
    )
    expect(await appliedPrice(saleId)).toBe(70)
    expect(await consumed(t)).toBe(1)
  })

  it('muitas confirmações simultâneas: as unidades consumidas nunca passam do limite', async () => {
    const limit = 3
    const t = await target(limit)
    const racers = await Promise.all(
      Array.from({ length: 8 }, async () => {
        const o = await order(t)
        return { ...o, p: await piece() }
      })
    )
    const results = await Promise.all(
      racers.map((r) => useCase.execute(admin, r.orderId, dto(r.itemId, [r.p])))
    )
    const prices = await Promise.all(results.map((r) => appliedPrice(r.saleId)))
    expect(prices.filter((p) => p === 80)).toHaveLength(limit)
    expect(prices.filter((p) => p === 120)).toHaveLength(8 - limit)
    expect(await consumed(t)).toBe(limit)
  })

  it('confirmação parcial consome só o que sai na venda', async () => {
    const t = await target(5)
    const { orderId, itemId } = await order(t, 3)
    const [p1, p2] = [await piece(), await piece()]
    await useCase.execute(
      admin,
      orderId,
      dto(itemId, [p1, p2], { retired: [{ itemId, quantity: 1 }] })
    )
    expect(await consumed(t)).toBe(2)
  })

  it('promoção vencida por tempo entre pedido e confirmação continua valendo', async () => {
    const t = await target(2, { endsAt: '2021-01-01' })
    const { orderId, itemId } = await order(t)
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, [await piece()])
    )
    expect(await appliedPrice(saleId)).toBe(80)
    expect(await consumed(t)).toBe(1)
  })

  it('falha ao criar a venda devolve as unidades e o pedido volta', async () => {
    const t = await target(2)
    const { orderId, itemId } = await order(t, 2)
    const sold = await piece()
    await ds.query(`UPDATE products SET status = 'SOLD' WHERE id = $1`, [sold])
    await expect(
      useCase.execute(admin, orderId, dto(itemId, [sold, await piece()]))
    ).rejects.toBeInstanceOf(ConflictException)
    expect(await consumed(t)).toBe(0)
    const [o] = await ds.query(`SELECT status FROM orders WHERE id = $1`, [
      orderId
    ])
    expect(o.status).toBe('CONTACTED')
  })

  it('administração mantendo o preço de uma promoção esgotada confirma sem falhar', async () => {
    const t = await target(1)
    await ds.query(
      `UPDATE promotion_targets SET units_consumed = 1 WHERE id = $1`,
      [t]
    )
    const { orderId, itemId } = await order(t)
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, [await piece()], {
        priceMode: 'KEEP_ORDER',
        keepPriceReason: 'combinado no WhatsApp'
      })
    )
    expect(await appliedPrice(saleId)).toBe(80)
    expect(await consumed(t)).toBe(1)
  })

  it('preview não consome e ignora reservas de outros pedidos (reserva não é trava)', async () => {
    const t = await target(2)
    const mine = await order(t, 2)
    const lines = async (id: UUID) =>
      (await preview.execute(admin, id)).lines[0]
    // sozinho: cabe
    expect(await lines(mine.orderId)).toMatchObject({
      limitExhausted: false,
      currentUnitPrice: '80.00'
    })
    // outro pedido reserva 1: não trava nada, o consume real ainda cabe as 2
    await order(t, 1)
    expect(await lines(mine.orderId)).toMatchObject({
      limitExhausted: false,
      currentUnitPrice: '80.00'
    })
    expect(await consumed(t)).toBe(0)
  })
})
