import { CartRuleTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule.typeorm.repository'
import { randomUUID, UUID } from 'crypto'
import { ConflictException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { ConfirmOrderDto } from '@/modules/order/application/dtos/order.dto'
import { ConfirmOrderUseCase } from '@/modules/order/application/use-cases/confirm-order.use-case'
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
 * Confirmação do pedido contra um Postgres REAL:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 confirm-order.integration
 */
const d = pgEnabled ? describe : describe.skip

d('confirmação do pedido (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let orders: OrderTypeOrmRepository
  let useCase: ConfirmOrderUseCase
  let createSale: CreateSaleUseCase
  const adminId = randomUUID() as UUID
  const customerId = randomUUID() as UUID
  const batchId = randomUUID() as UUID
  const modelId = randomUUID() as UUID
  const admin = { id: adminId, role: Role.ADMIN } as UserPayload
  const noop = { execute: jest.fn() }
  let serial = 0

  const piece = async (price = '100.00'): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1, $2, $3, $4, 10, $5, 'IN_STOCK', '2020-01-01')`,
      [
        id,
        `0126A-AN-MOD-${String(++serial).padStart(3, '0')}`,
        modelId,
        batchId,
        price
      ]
    )
    return id
  }
  const order = async (
    status = 'CONTACTED',
    quantity = 1,
    unitPrice = '80.00'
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
      `INSERT INTO order_items (id, order_id, product_model_id, quantity, unit_price)
       VALUES ($1, $2, $3, $4, $5)`,
      [itemId, orderId, modelId, quantity, unitPrice]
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
    createSale = new CreateSaleUseCase(
      new CreateSaleStrategyFactory(null as never, admins)
    )
    orders = new OrderTypeOrmRepository(ds)
    useCase = new ConfirmOrderUseCase(
      orders,
      { currentPrices: async () => new Map([[modelId, '120.00']]) } as never,
      createSale,
      noop as never,
      new PromotionTypeOrmRepository(ds),
      new CartRuleTypeOrmRepository(ds)
    )
  })
  afterAll(async () => drop?.())

  it('administração confirma pedido seu com peças do estoque central e venda nasce PENDING', async () => {
    const { orderId, itemId } = await order('CONTACTED', 2)
    const [p1, p2] = [await piece(), await piece()]
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, [p1, p2])
    )
    const [sale] = await ds.query(
      `SELECT status, order_id, total_amount FROM sales WHERE id = $1`,
      [saleId]
    )
    expect(sale.status).toBe('PENDING')
    expect(sale.order_id).toBe(orderId)
    const [o] = await ds.query(
      `SELECT status, confirmed_at, price_kept_reason FROM orders WHERE id = $1`,
      [orderId]
    )
    expect(o.status).toBe('CONFIRMED')
    expect(o.confirmed_at).not.toBeNull()
    expect(o.price_kept_reason).toBeNull()
  })

  it('a venda criada guarda order_id e applied_price', async () => {
    const { orderId, itemId } = await order('CONTACTED', 1, '80.00')
    const p = await piece('100.00')
    const { saleId } = await useCase.execute(
      admin,
      orderId,
      dto(itemId, [p], {
        priceMode: 'KEEP_ORDER',
        keepPriceReason: 'combinado no WhatsApp'
      })
    )
    const rows = await ds.query(
      `SELECT sp.applied_price, s.order_id, s.total_amount
         FROM sale_products sp JOIN sales s ON s.id = sp.sale_id WHERE s.id = $1`,
      [saleId]
    )
    expect(rows).toHaveLength(1)
    expect(Number(rows[0].applied_price)).toBe(80)
    expect(Number(rows[0].total_amount)).toBe(80)
    expect(rows[0].order_id).toBe(orderId)
    const [o] = await ds.query(
      `SELECT price_kept_reason FROM orders WHERE id = $1`,
      [orderId]
    )
    expect(o.price_kept_reason).toBe('combinado no WhatsApp')
  })

  it('confirmação parcial grava a quantidade retirada no item', async () => {
    const { orderId, itemId } = await order('CONTACTED', 3)
    const p = await piece()
    await useCase.execute(
      admin,
      orderId,
      dto(itemId, [p], { retired: [{ itemId, quantity: 2 }] })
    )
    const [item] = await ds.query(
      `SELECT retired_quantity FROM order_items WHERE id = $1`,
      [itemId]
    )
    expect(item.retired_quantity).toBe(2)
  })

  it('duas confirmações simultâneas do mesmo pedido criam uma venda só; a outra recebe 409', async () => {
    const { orderId, itemId } = await order('CONTACTED', 1)
    const [p1, p2] = [await piece(), await piece()]
    const results = await Promise.allSettled([
      useCase.execute(admin, orderId, dto(itemId, [p1])),
      useCase.execute(admin, orderId, dto(itemId, [p2]))
    ])
    const ok = results.filter((r) => r.status === 'fulfilled')
    const failed = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected'
    )
    expect(ok).toHaveLength(1)
    expect(failed).toHaveLength(1)
    expect(failed[0].reason).toBeInstanceOf(ConflictException)
    const sales = await ds.query(`SELECT id FROM sales WHERE order_id = $1`, [
      orderId
    ])
    expect(sales).toHaveLength(1)
  })

  it('se a venda falha (peça fora do estoque central), o pedido volta a CONTACTED e sem retiradas', async () => {
    const { orderId, itemId } = await order('CONTACTED', 2)
    const sold = await piece()
    await ds.query(`UPDATE products SET status = 'SOLD' WHERE id = $1`, [sold])
    const ok = await piece()
    await expect(
      useCase.execute(
        admin,
        orderId,
        dto(itemId, [sold], {
          retired: [{ itemId, quantity: 1 }],
          priceMode: 'KEEP_ORDER',
          keepPriceReason: 'motivo valido'
        })
      )
    ).rejects.toBeInstanceOf(ConflictException)
    const [o] = await ds.query(
      `SELECT status, confirmed_at, price_kept_reason FROM orders WHERE id = $1`,
      [orderId]
    )
    expect(o).toEqual({
      status: 'CONTACTED',
      confirmed_at: null,
      price_kept_reason: null
    })
    const [item] = await ds.query(
      `SELECT retired_quantity FROM order_items WHERE id = $1`,
      [itemId]
    )
    expect(item.retired_quantity).toBe(0)
    expect(
      await ds.query(`SELECT id FROM sales WHERE order_id = $1`, [orderId])
    ).toHaveLength(0)
    // e a mesma tentativa certa depois funciona
    await expect(
      useCase.execute(admin, orderId, dto(itemId, [ok, await piece()]))
    ).resolves.toHaveProperty('saleId')
  })
})
