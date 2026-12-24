import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { Unit } from '@/shared/common/value-object/unit.vo'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { ProductReadTypeormRepository } from '@/shared/infra/persistence/typeorm/kpi/reseller/product-read.typeorm.repository'
import { SaleReadTypeormRepository } from '@/shared/infra/persistence/typeorm/kpi/admin/sale-read.typeorm.repository'
import { OrderItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/order/order-item.typeorm.entity'
import { OrderTypeOrmEntity } from '@/shared/infra/persistence/typeorm/order/order.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { SaleProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale-product.typeorm.entity'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { SaleTypeOrmRepository } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.repository'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Preço aplicado por peça e vínculo com o pedido, contra um Postgres REAL:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 sale-applied-price
 */
const d = pgEnabled ? describe : describe.skip

d('venda com preço aplicado (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: SaleTypeOrmRepository
  let kpi: SaleReadTypeormRepository
  const resellerId = randomUUID() as UUID
  const customerId = randomUUID() as UUID
  const batchId = randomUUID() as UUID
  const modelId = randomUUID() as UUID
  const period = {
    start: new Date('2026-12-01T00:00:00Z'),
    end: new Date('2026-12-31T23:59:59Z')
  }

  const piece = async (price: string): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1, $2, $3, $4, 10, $5, 'IN_STOCK', '2020-01-01')`,
      [id, `0126A-AA-AAA-${id.slice(0, 6)}`, modelId, batchId, price]
    )
    return id
  }
  const orderRow = async (): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, items_key, assigned_by)
       VALUES ($1, $2, $3, $4, 'FALLBACK_ADMIN')`,
      [id, id.slice(0, 6).toUpperCase(), customerId, id.replace(/-/g, '')]
    )
    return id
  }
  const makeSale = (
    productIds: UUID[],
    total: string,
    opts: {
      orderId?: UUID
      applied?: Map<UUID, string>
      status?: SaleStatus
    } = {}
  ) =>
    new Sale(
      randomUUID() as UUID,
      customerId,
      resellerId,
      productIds,
      new Date('2026-12-10'),
      new Currency(total),
      PaymentMethod.PIX,
      new Unit(1),
      opts.status ?? SaleStatus.CONFIRMED,
      new Unit(0),
      new Unit(0),
      undefined,
      opts.orderId ?? null,
      opts.applied ?? new Map()
    )

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity,
      ProductModelMergeTypeOrmEntity,
      CategoryTypeOrmEntity,
      BatchTypeOrmEntity,
      SaleTypeOrmEntity,
      SaleProductTypeOrmEntity,
      CustomerTypeOrmEntity,
      InventoryProductTypeOrmEntity,
      InventoryTypeOrmEntity,
      UserTypeOrmEntity,
      OrderTypeOrmEntity,
      OrderItemTypeOrmEntity
    ]))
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
       VALUES ($1, 'Rev', 'X', '11912345678', $2, 'x', 'RESELLER', 'Rua', 'ACTIVE')`,
      [resellerId, `${resellerId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1, 'Cliente', '11987654321')`,
      [customerId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Modelo', $2, 10, 'x', 'modelo')`,
      [modelId, categoryId]
    )
    repo = new SaleTypeOrmRepository(ds.getRepository(SaleTypeOrmEntity), ds)
    kpi = new SaleReadTypeormRepository(
      ds.getRepository(SaleTypeOrmEntity),
      ds.getRepository(UserTypeOrmEntity),
      ds.getRepository(ProductTypeOrmEntity)
    )
  })
  afterAll(async () => drop?.())

  it('grava e lê order_id e applied_price por peça (findById e findPage)', async () => {
    const [a, b] = [await piece('100.00'), await piece('50.00')]
    const orderId = await orderRow()
    const sale = makeSale([a, b], '140.00', {
      orderId,
      applied: new Map([[a, '90.00']])
    })
    await repo.create(sale)

    const read = await repo.findById(sale.id)
    expect(read?.orderId).toBe(orderId)
    expect([...(read?.appliedPrices ?? [])]).toEqual([[a, '90.00']])

    const page = await repo.findPage({ page: 1, limit: 50 } as never)
    const fromPage = page.items.find((s) => s.id === sale.id)
    expect(fromPage?.appliedPrices.get(a)).toBe('90.00')
    expect(fromPage?.appliedPrices.has(b)).toBe(false)
  })

  it('venda sem extras continua igual (applied_price nulo)', async () => {
    const a = await piece('100.00')
    const sale = makeSale([a], '100.00')
    await repo.create(sale)

    const rows = await ds.query(
      `SELECT applied_price FROM sale_products WHERE sale_id = $1`,
      [sale.id]
    )
    expect(rows).toEqual([{ applied_price: null }])
    const read = await repo.findById(sale.id)
    expect(read?.orderId).toBeNull()
    expect(read?.appliedPrices.size).toBe(0)
  })

  it('update regrava as linhas: o aplicado da peça removida some e o da que fica permanece', async () => {
    const [a, b, c] = [
      await piece('100.00'),
      await piece('50.00'),
      await piece('30.00')
    ]
    const sale = makeSale([a, b], '130.00', {
      applied: new Map([[a, '80.00']]),
      status: SaleStatus.PENDING
    })
    await repo.create(sale)

    sale.productIds = [b, c]
    sale.appliedPrices = new Map()
    await repo.updateLocked(sale.id, () => sale)
    expect((await repo.findById(sale.id))?.appliedPrices.size).toBe(0)
    const rows = await ds.query(
      `SELECT product_id FROM sale_products WHERE sale_id = $1 AND applied_price IS NOT NULL`,
      [sale.id]
    )
    expect(rows).toEqual([])
  })

  it('update que mantém a peça preserva o preço aplicado dela (apaga e regrava as linhas)', async () => {
    const [a, b, c] = [
      await piece('100.00'),
      await piece('50.00'),
      await piece('30.00')
    ]
    const sale = makeSale([a, b], '130.00', {
      applied: new Map([[a, '80.00']]),
      status: SaleStatus.PENDING
    })
    await repo.create(sale)

    sale.productIds = [a, c]
    await repo.updateLocked(sale.id, () => sale)

    const read = await repo.findById(sale.id)
    expect(read?.productIds).toEqual([a, c])
    expect(read?.appliedPrices.get(a)).toBe('80.00')
    expect(read?.appliedPrices.has(c)).toBe(false)
  })

  it('apagar o pedido deixa a venda com order_id nulo', async () => {
    const a = await piece('100.00')
    const orderId = await orderRow()
    const sale = makeSale([a], '100.00', { orderId })
    await repo.create(sale)

    await ds.query(`DELETE FROM orders WHERE id = $1`, [orderId])

    const read = await repo.findById(sale.id)
    expect(read).not.toBeNull()
    expect(read?.orderId).toBeNull()
  })

  describe('KPI de venda usa COALESCE(applied_price, salePrice)', () => {
    let sale: Sale
    let a: UUID
    let b: UUID
    let otherBatch: UUID

    beforeAll(async () => {
      otherBatch = randomUUID() as UUID
      const supplier = (await ds.query(`SELECT id FROM suppliers LIMIT 1`))[0]
        .id
      await ds.query(
        `INSERT INTO batches (id, arrival_date, supplier_id) VALUES ($1, '2020-01-01', $2)`,
        [otherBatch, supplier]
      )
      a = randomUUID() as UUID
      await ds.query(
        `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
         VALUES ($1, '0126A-AA-AAA-KPI1', $2, $3, 10, 200, 'SOLD', '2020-01-01')`,
        [a, modelId, otherBatch]
      )
      b = randomUUID() as UUID
      await ds.query(
        `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
         VALUES ($1, '0126A-AA-AAA-KPI2', $2, $3, 10, 100, 'SOLD', '2020-01-01')`,
        [b, modelId, otherBatch]
      )
      sale = makeSale([a, b], '250.00', { applied: new Map([[a, '150.00']]) })
      await repo.create(sale)
    })

    const priceOf = (
      products: { productId: UUID; salePrice: unknown }[],
      id: UUID
    ) => products.find((p) => p.productId === id)?.salePrice

    it('faturamento do lote soma o preço efetivo das peças', async () => {
      const r = await kpi.totalBillingByBatchId(otherBatch)
      expect(r.total).toBe(250)
    })

    it('vendas no período mostram o preço efetivo por peça', async () => {
      const r = await kpi.salesInPeriod(period as never)
      const found = r.sales.find((s) => s.id === sale.id)
      expect(priceOf(found!.products, a)).toBe('150.00')
      expect(priceOf(found!.products, b)).toBe('100.00')
    })

    it('vendas por revendedora (id) mostram o preço efetivo por peça', async () => {
      const r = await kpi.salesByResellerId(resellerId, {
        ...period
      } as never)
      const found = r.sales.find((s) => s.id === sale.id)
      expect(priceOf(found!.products, a)).toBe('150.00')
      expect(priceOf(found!.products, b)).toBe('100.00')
    })

    it('vendas por revendedora mostram o preço efetivo por peça', async () => {
      const r = await kpi.salesByReseller({ ...period } as never)
      const found = r.flatMap((x) => x.sales).find((s) => s.id === sale.id)
      expect(priceOf(found!.products, a)).toBe('150.00')
      expect(priceOf(found!.products, b)).toBe('100.00')
    })
  })

  describe('KPI de produtos mais vendidos da revendedora usa o preço aplicado', () => {
    it('totalValue e salePrice refletem o aplicado; sem aplicado vale o salePrice', async () => {
      const rid = randomUUID() as UUID
      await ds.query(
        `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status)
         VALUES ($1, 'Rev', 'KPI', '11912345678', $2, 'x', 'RESELLER', 'Rua', 'ACTIVE')`,
        [rid, `${rid}@teste.local`]
      )
      const mk = async (name: string) => {
        const id = randomUUID() as UUID
        await ds.query(
          `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
           VALUES ($1, $2, $3, 10, 'x', $4)`,
          [id, name, randomUUID(), `m-${id}`]
        )
        return id
      }
      const [withApplied, plain] = [await mk('Com aplicado'), await mk('Sem')]
      const pieceOf = async (model: UUID, price: string) => {
        const id = randomUUID() as UUID
        await ds.query(
          `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
           VALUES ($1, $2, $3, $4, 10, $5, 'SOLD', '2020-01-01')`,
          [id, `0126A-AA-AAA-${id.slice(0, 6)}`, model, batchId, price]
        )
        return id
      }
      const [p1, p2, p3] = [
        await pieceOf(withApplied, '200.00'),
        await pieceOf(withApplied, '200.00'),
        await pieceOf(plain, '70.00')
      ]
      const sale = new Sale(
        randomUUID() as UUID,
        customerId,
        rid,
        [p1, p2, p3],
        new Date('2026-12-10'),
        new Currency('390.00'),
        PaymentMethod.PIX,
        new Unit(1),
        SaleStatus.CONFIRMED,
        new Unit(0),
        new Unit(0),
        undefined,
        null,
        new Map([[p1, '150.00']])
      )
      await repo.create(sale)

      const reader = new ProductReadTypeormRepository(
        ds.getRepository(ProductTypeOrmEntity),
        ds.getRepository(ProductModelTypeOrmEntity),
        ds.getRepository(SaleTypeOrmEntity)
      )
      const rows = await reader.topSellingProducts(rid, { ...period } as never)
      const byModel = Object.fromEntries(rows.map((r) => [r.modelId, r]))
      expect(byModel[withApplied].totalValue).toBe('350.00')
      expect(byModel[withApplied].salePrice).toBe('200.00')
      expect(byModel[plain].totalValue).toBe('70.00')
      expect(byModel[plain].salePrice).toBe('70.00')
    })
  })
})
