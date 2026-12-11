import { randomUUID, UUID } from 'crypto'
import { ConflictException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { CartRuleTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule.typeorm.repository'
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
 * Confirmação com regras de carrinho contra um Postgres REAL (inclui a
 * concorrência de verdade pelo último uso):
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 confirm-order-cart-rules.integration
 */
const d = pgEnabled ? describe : describe.skip

d('confirmação com regras de carrinho (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let useCase: ConfirmOrderUseCase
  let preview: PreviewOrderConfirmationUseCase
  let orderRepo: OrderTypeOrmRepository
  const adminId = randomUUID() as UUID
  const customerId = randomUUID() as UUID
  const batchId = randomUUID() as UUID
  const modelId = randomUUID() as UUID
  const admin = { id: adminId, role: Role.ADMIN } as UserPayload
  const noop = { execute: jest.fn() }
  let serial = 0

  const piece = async (): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1, $2, $3, $4, 10, 100, 'IN_STOCK', '2020-01-01')`,
      [
        id,
        `0126B-AN-MOD-${String(++serial).padStart(3, '0')}`,
        modelId,
        batchId
      ]
    )
    return id
  }
  const pieces = (n: number) => Promise.all(Array.from({ length: n }, piece))

  type RuleOver = {
    code?: string | null
    maxUses?: number | null
    consumed?: number
    perCustomer?: number | null
    kind?: string
    params?: object
    minItems?: number | null
    firstPurchase?: boolean
    /** vencida e encerrada: o pedido existente ainda vale */
    expired?: boolean
  }
  const rule = async (o: RuleOver = {}): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO cart_rules (id, name, kind, code, starts_at, ends_at, ended_at, max_uses,
                               uses_consumed, per_customer_uses, min_items, params, created_by, scope, first_purchase_only)
       VALUES ($1,'Regra',$2,$3,'2020-01-01','2020-02-01',$4,$5,$6,$7,$8,$9,$10,
               '{"all": true, "models": [], "categories": []}', $11)`,
      [
        id,
        o.kind ?? 'ORDER_DISCOUNT',
        o.code === undefined ? null : o.code,
        o.expired === false ? null : '2020-01-15',
        o.maxUses ?? null,
        o.consumed ?? 0,
        o.perCustomer ?? null,
        o.minItems ?? null,
        JSON.stringify(o.params ?? { discountKind: 'AMOUNT', value: '10.01' }),
        adminId,
        o.firstPurchase ?? false
      ]
    )
    return id
  }
  /** Pedido com um item de `quantity` × `unitPrice` e as regras (desconto gravado só no item). */
  const order = async (
    ruleIds: UUID[],
    quantity: number,
    discount = '10.01',
    unitPrice = '100.00'
  ): Promise<{ orderId: UUID; itemId: UUID }> => {
    const orderId = randomUUID() as UUID
    const itemId = randomUUID() as UUID
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, items_key, assigned_by, status)
       VALUES ($1, $2, $3, $4, 'FALLBACK_ADMIN', 'CONTACTED')`,
      [
        orderId,
        orderId.slice(0, 6).toUpperCase(),
        customerId,
        orderId.replace(/-/g, '')
      ]
    )
    await ds.query(
      `INSERT INTO order_items (id, order_id, product_model_id, quantity, unit_price, discount)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [itemId, orderId, modelId, quantity, unitPrice, discount]
    )
    for (const ruleId of ruleIds) {
      await ds.query(
        `INSERT INTO order_applied_rules (id, order_id, rule_id, code, name, total_discount)
         VALUES ($1, $2, $3, NULL, 'Regra', $4)`,
        [randomUUID(), orderId, ruleId, discount]
      )
    }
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
  const appliedCents = async (saleId: string): Promise<number[]> =>
    (
      await ds.query(
        `SELECT applied_price FROM sale_products WHERE sale_id = $1 ORDER BY applied_price`,
        [saleId]
      )
    ).map((r: { applied_price: string }) =>
      Math.round(Number(r.applied_price) * 100)
    )
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0)
  const rule1 = async (ruleId: UUID) =>
    (
      await ds.query(
        `SELECT uses_consumed, (SELECT COUNT(*)::int FROM cart_rule_redemptions WHERE rule_id = $1) AS reds
           FROM cart_rules WHERE id = $1`,
        [ruleId]
      )
    )[0] as { uses_consumed: number; reds: number }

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
       VALUES ($1, 'Modelo', $2, 100, 'x', 'modelo')`,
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
    orderRepo = orders
    const pricing = {
      currentPrices: async () => new Map([[modelId, '100.00']])
    } as never
    const promotions = new PromotionTypeOrmRepository(ds)
    const cartRules = new CartRuleTypeOrmRepository(ds)
    useCase = new ConfirmOrderUseCase(
      orders,
      pricing,
      createSale,
      noop as never,
      promotions,
      cartRules
    )
    preview = new PreviewOrderConfirmationUseCase(
      orders,
      pricing,
      promotions,
      cartRules
    )
  })
  afterAll(async () => drop?.())

  it('confirmação total com cupom vencido por tempo: soma das peças == total recalculado, centavos ímpares, 1 resgate', async () => {
    const r = await rule({ code: 'CUPOM', maxUses: 5 })
    const { orderId, itemId } = await order([r], 3)
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, await pieces(3))
    )
    const cents = await appliedCents(saleId)
    // 3 × 100,00 − 10,01 = 289,99 rateado 3,34 / 3,34 / 3,33
    expect(cents).toEqual([9666, 9666, 9667])
    expect(sum(cents)).toBe(28999)
    const [sale] = await ds.query(
      `SELECT total_amount FROM sales WHERE id = $1`,
      [saleId]
    )
    expect(Number(sale.total_amount)).toBe(289.99)
    expect(await rule1(r)).toEqual({ uses_consumed: 1, reds: 1 })
    const [red] = await ds.query(
      `SELECT discount, customer_id FROM cart_rule_redemptions WHERE rule_id = $1`,
      [r]
    )
    expect(Number(red.discount)).toBe(10.01)
    expect(red.customer_id).toBe(customerId)
  })

  it('regra sem limite aplica o desconto e grava o resgate (contador informativo)', async () => {
    const r = await rule({ params: { discountKind: 'PERCENT', value: '10' } })
    const { orderId, itemId } = await order([r], 2, '20.00')
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, await pieces(2))
    )
    expect(sum(await appliedCents(saleId))).toBe(18000)
    expect(await rule1(r)).toEqual({ uses_consumed: 1, reds: 1 })
  })

  it('primeira compra: dois pedidos abertos da cliente, só o primeiro a confirmar leva o desconto; a prévia do segundo mostra CUSTOMER_LIMIT', async () => {
    const r = await rule({
      params: { discountKind: 'AMOUNT', value: '10.00' },
      firstPurchase: true
    })
    const a = await order([r], 1, '10.00')
    const b = await order([r], 1, '10.00')
    const first = await useCase.execute(
      admin,
      a.orderId,
      dto(a.itemId, await pieces(1))
    )
    expect(sum(await appliedCents(first.saleId))).toBe(9000)
    const pv = await preview.execute(admin, b.orderId)
    expect(pv.ruleLost.map((l) => l.kind)).toEqual(['CUSTOMER_LIMIT'])
    const second = await useCase.execute(
      admin,
      b.orderId,
      dto(b.itemId, await pieces(1))
    )
    expect(sum(await appliedCents(second.saleId))).toBe(10000)
    expect(await rule1(r)).toEqual({ uses_consumed: 1, reds: 1 })
  })

  it('parcial que quebra o mínimo de peças: a regra cai sem consumir e o preço sai cheio', async () => {
    const r = await rule({ code: 'MIN3', maxUses: 5, minItems: 3 })
    const { orderId, itemId } = await order([r], 3)
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, await pieces(2), { retired: [{ itemId, quantity: 1 }] })
    )
    expect(await appliedCents(saleId)).toEqual([10000, 10000])
    expect(await rule1(r)).toEqual({ uses_consumed: 0, reds: 0 })
  })

  it('parcial que desfaz a faixa e o X leve Y: totais corretos', async () => {
    const tier = await rule({
      code: 'FAIXA',
      maxUses: 5,
      params: {
        discountKind: 'PERCENT',
        value: '0',
        tiers: [{ by: 'ITEMS', min: '3', value: '10' }]
      }
    })
    const a = await order([tier], 3, '30.00')
    const full = await useCase.execute(
      admin,
      a.orderId,
      dto(a.itemId, await pieces(3))
    )
    expect(sum(await appliedCents(full.saleId))).toBe(27000)
    const b = await order([tier], 3, '30.00')
    const part = await useCase.execute(
      admin,
      b.orderId,
      dto(b.itemId, await pieces(2), {
        retired: [{ itemId: b.itemId, quantity: 1 }]
      })
    )
    expect(sum(await appliedCents(part.saleId))).toBe(20000)
    expect(await rule1(tier)).toEqual({ uses_consumed: 1, reds: 1 })

    const bx = await rule({
      kind: 'BUY_X_GET_Y',
      params: { buy: 2, get: 1, percentOff: '100.00' }
    })
    const c = await order([bx], 3, '100.00')
    const grp = await useCase.execute(
      admin,
      c.orderId,
      dto(c.itemId, await pieces(3))
    )
    expect(sum(await appliedCents(grp.saleId))).toBe(20000)
    const e = await order([bx], 3, '100.00')
    const brk = await useCase.execute(
      admin,
      e.orderId,
      dto(e.itemId, await pieces(2), {
        retired: [{ itemId: e.itemId, quantity: 1 }]
      })
    )
    expect(sum(await appliedCents(brk.saleId))).toBe(20000)
  })

  it('combo que deixa de fechar com a peça retirada perde o desconto', async () => {
    const bundle = await rule({
      kind: 'BUNDLE',
      params: {
        items: [{ productModelId: modelId, quantity: 2 }],
        bundlePrice: '150.00'
      }
    })
    const full = await order([bundle], 2, '50.00')
    const f = await useCase.execute(
      admin,
      full.orderId,
      dto(full.itemId, await pieces(2))
    )
    expect(sum(await appliedCents(f.saleId))).toBe(15000)
    const part = await order([bundle], 3, '50.00')
    const p = await useCase.execute(
      admin,
      part.orderId,
      dto(part.itemId, await pieces(1), {
        retired: [{ itemId: part.itemId, quantity: 2 }]
      })
    )
    expect(sum(await appliedCents(p.saleId))).toBe(10000)
  })

  it('cupom esgotado antes da confirmação: prévia com ruleLost, venda sem desconto, contador intacto', async () => {
    const r = await rule({ code: 'ESGOTADO', maxUses: 1, consumed: 1 })
    const { orderId, itemId } = await order([r], 2)
    const pv = await preview.execute(admin, orderId)
    expect(pv.ruleLost.map((l) => l.kind)).toEqual(['LIMIT_EXHAUSTED'])
    expect(pv.appliedRules).toEqual([])
    expect(pv.currentTotal).toBe('200.00')
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, await pieces(2))
    )
    expect(await appliedCents(saleId)).toEqual([10000, 10000])
    expect(await rule1(r)).toEqual({ uses_consumed: 1, reds: 0 })
  })

  it('uso por cliente excedido: CUSTOMER_LIMIT e sem desconto', async () => {
    const r = await rule({ code: 'UMPORCLIENTE', perCustomer: 1 })
    const past = await order([], 1)
    await ds.query(
      `INSERT INTO cart_rule_redemptions (id, rule_id, order_id, customer_id, discount)
       VALUES ($1, $2, $3, $4, 5)`,
      [randomUUID(), r, past.orderId, customerId]
    )
    const { orderId, itemId } = await order([r], 1)
    const pv = await preview.execute(admin, orderId)
    expect(pv.ruleLost.map((l) => l.kind)).toEqual(['CUSTOMER_LIMIT'])
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, await pieces(1))
    )
    expect(await appliedCents(saleId)).toEqual([10000])
  })

  it('KEEP_ORDER (admin) mantém o desconto gravado mesmo com o limite esgotado', async () => {
    const r = await rule({ code: 'KEEP', maxUses: 1, consumed: 1 })
    const { orderId, itemId } = await order([r], 2, '10.01')
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, await pieces(2), {
        priceMode: 'KEEP_ORDER',
        keepPriceReason: 'combinado no WhatsApp'
      })
    )
    const cents = await appliedCents(saleId)
    expect(cents).toEqual([9499, 9500])
    expect(sum(cents)).toBe(20000 - 1001)
    expect(await rule1(r)).toEqual({ uses_consumed: 1, reds: 0 })
  })

  it('falha ao criar a venda devolve o uso da regra e o pedido volta a CONTACTED', async () => {
    const r = await rule({ code: 'FALHA', maxUses: 1 })
    const { orderId, itemId } = await order([r], 1)
    const sold = await piece()
    await ds.query(`UPDATE products SET status = 'SOLD' WHERE id = $1`, [sold])
    await expect(
      useCase.execute(admin, orderId, dto(itemId, [sold]))
    ).rejects.toBeInstanceOf(ConflictException)
    expect(await rule1(r)).toEqual({ uses_consumed: 0, reds: 0 })
    const [o] = await ds.query(`SELECT status FROM orders WHERE id = $1`, [
      orderId
    ])
    expect(o.status).toBe('CONTACTED')
    // o uso devolvido vale para a próxima confirmação
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, await pieces(1))
    )
    expect(sum(await appliedCents(saleId))).toBe(10000 - 1001)
    expect(await rule1(r)).toEqual({ uses_consumed: 1, reds: 1 })
  })

  it('concorrência real: dois pedidos disputam o último uso; um só mantém o desconto e o contador não passa do limite', async () => {
    const r = await rule({ code: 'ULTIMO', maxUses: 1 })
    const a = await order([r], 1)
    const b = await order([r], 1)
    const [pa, pb] = await pieces(2)
    const results = await Promise.all([
      useCase.execute(admin, a.orderId, dto(a.itemId, [pa])),
      useCase.execute(admin, b.orderId, dto(b.itemId, [pb]))
    ])
    const totals = (
      await Promise.all(results.map((x) => appliedCents(x.saleId)))
    )
      .map((c) => sum(c))
      .sort()
    expect(totals).toEqual([10000 - 1001, 10000].sort())
    expect(await rule1(r)).toEqual({ uses_consumed: 1, reds: 1 })
  })

  it('concorrência real: o mesmo pedido confirmado duas vezes ao mesmo tempo cria uma venda, um resgate; a outra recebe 409', async () => {
    const r = await rule({ code: 'DUPLA', maxUses: 5 })
    const { orderId, itemId } = await order([r], 1)
    const [p1, p2] = await pieces(2)
    const results = await Promise.allSettled([
      useCase.execute(admin, orderId, dto(itemId, [p1])),
      useCase.execute(admin, orderId, dto(itemId, [p2]))
    ])
    const failed = results.filter(
      (x): x is PromiseRejectedResult => x.status === 'rejected'
    )
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
    expect(failed).toHaveLength(1)
    expect(failed[0].reason).toBeInstanceOf(ConflictException)
    expect(
      await ds.query(`SELECT id FROM sales WHERE order_id = $1`, [orderId])
    ).toHaveLength(1)
    expect(await rule1(r)).toEqual({ uses_consumed: 1, reds: 1 })
  })

  it('desfecho confirmado gravado: parcial com regra perdida mostra o desconto da venda no detalhe e na lista', async () => {
    const r = await rule({ code: 'MIN3B', maxUses: 5, minItems: 3 })
    const { orderId, itemId } = await order([r], 3)
    await useCase.execute(
      admin,
      orderId,
      dto(itemId, await pieces(2), { retired: [{ itemId, quantity: 1 }] })
    )
    const detail = await orderRepo.findDetail(orderId)
    // a regra caiu: o item da venda não tem desconto, a regra ficou em zero
    expect(detail?.order.items[0].discount).toBe('10.01')
    expect(detail?.order.items[0].confirmedDiscount).toBe('0.00')
    expect(detail?.order.appliedRules[0].confirmedDiscount).toBe('0.00')
    const page = await orderRepo.pageForAdmin({
      status: 'CONFIRMED' as never,
      search: orderId.slice(0, 6).toUpperCase(),
      page: 1,
      limit: 5
    })
    // 2 peças vendidas × 100,00, sem o desconto de 10,01 do pedido
    expect(page.items.find((x) => x.id === orderId)?.total).toBe('200.00')
  })

  it('desfecho confirmado de venda com desconto: grava item e regra e a falha da venda zera de novo', async () => {
    const r = await rule({ code: 'GRAVA', maxUses: 1 })
    const { orderId, itemId } = await order([r], 2)
    const sold = await piece()
    await ds.query(`UPDATE products SET status = 'SOLD' WHERE id = $1`, [sold])
    await expect(
      useCase.execute(admin, orderId, dto(itemId, [sold, await piece()]))
    ).rejects.toBeInstanceOf(ConflictException)
    const cols = async () => ({
      item: (
        await ds.query(
          `SELECT confirmed_discount FROM order_items WHERE id = $1`,
          [itemId]
        )
      )[0].confirmed_discount,
      rule: (
        await ds.query(
          `SELECT confirmed_discount FROM order_applied_rules WHERE order_id = $1`,
          [orderId]
        )
      )[0].confirmed_discount
    })
    expect(await cols()).toEqual({ item: null, rule: null })
    await useCase.execute(admin, orderId, dto(itemId, await pieces(2)))
    expect(await cols()).toEqual({ item: '10.01', rule: '10.01' })
  })

  it('concorrência real: limite por cliente 1 e dois pedidos da mesma cliente; um desconto só, contador e resgates coerentes', async () => {
    const r = await rule({ code: 'PORCLIENTE', perCustomer: 1 })
    const a = await order([r], 1)
    const b = await order([r], 1)
    const [pa, pb] = await pieces(2)
    const results = await Promise.all([
      useCase.execute(admin, a.orderId, dto(a.itemId, [pa])),
      useCase.execute(admin, b.orderId, dto(b.itemId, [pb]))
    ])
    const totals = (
      await Promise.all(results.map((x) => appliedCents(x.saleId)))
    )
      .map((c) => sum(c))
      .sort()
    expect(totals).toEqual([10000 - 1001, 10000].sort())
    expect(await rule1(r)).toEqual({ uses_consumed: 1, reds: 1 })
    const [red] = await ds.query(
      `SELECT customer_id FROM cart_rule_redemptions WHERE rule_id = $1`,
      [r]
    )
    expect(red.customer_id).toBe(customerId)
  })

  it('pedido legado (sem regras gravadas) segue exatamente como antes', async () => {
    const { orderId, itemId } = await order([], 2, '0.00')
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, await pieces(2))
    )
    expect(await appliedCents(saleId)).toEqual([10000, 10000])
  })
})
