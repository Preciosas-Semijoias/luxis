import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { OrderTypeOrmRepository } from '@/shared/infra/persistence/typeorm/order/order.typeorm.repository'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { ProductModelPriceTypeOrmQuery } from '@/shared/infra/persistence/typeorm/product-model/product-model-price.typeorm-query'
import { ProductReadTypeormRepository } from '@/shared/infra/persistence/typeorm/kpi/reseller/product-read.typeorm.repository'
import { InventoryReadTypeormRepository } from '@/shared/infra/persistence/typeorm/kpi/reseller/inventory-read.typeorm.repository'
import { totalProductsInStock } from '@/shared/infra/persistence/typeorm/kpi/admin/product-read-methods/total-products-in-stock'
import { productsInStock } from '@/shared/infra/persistence/typeorm/kpi/admin/product-read-methods/products-in-stock'
import { productsInStockForMoreThanXDays } from '@/shared/infra/persistence/typeorm/kpi/admin/product-read-methods/products-in-stock-for-more-than-x-days'
import { totalProductsInStockForMoreThanXDays } from '@/shared/infra/persistence/typeorm/kpi/admin/product-read-methods/total-products-in-stock-for-more-than-x-days'
import { productsInStockForMoreThanXDaysByModel } from '@/shared/infra/persistence/typeorm/kpi/admin/product-read-methods/products-in-stock-for-more-than-x-days-by-model'
import { totalProductsWithResellers } from '@/shared/infra/persistence/typeorm/kpi/admin/product-read-methods/total-products-with-resellers'
import { productsWithResellers } from '@/shared/infra/persistence/typeorm/kpi/admin/product-read-methods/products-with-resellers'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'

/**
 * Caracterização das consultas SQL que definem "estoque/disponível": uma peça
 * em QUARANTINE, AT_SUPPLIER ou LOST nunca é contada. Postgres real:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality --maxWorkers=1
 * Complementa test/unit/quality/status-isolation.spec.ts (validações em memória).
 */
const d = pgEnabled ? describe : describe.skip

const NEW_STATES = [
  ProductStatus.QUARANTINE,
  ProductStatus.AT_SUPPLIER,
  ProductStatus.LOST
]
const ALL_STATES = Object.values(ProductStatus)

d('Estados novos da peça: consultas de estoque (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let productRepo: ProductTypeOrmRepository
  const productOrm = () => ds.getRepository(ProductTypeOrmEntity)

  const categoryId = randomUUID()
  const supplierId = randomUUID()
  const batchId = randomUUID()
  const resellerId = randomUUID()
  const baseModel = randomUUID()
  /** Um modelo só com peças de UM estado novo (para catálogo e pedidos). */
  const onlyModel: Record<string, string> = {}
  const noParams = {} as never
  const idOf: Record<string, string> = {}

  /** Número de série válido (o mapeador de domínio valida o formato) por rótulo. */
  const labelOf: Record<string, string> = {}
  let counter = 0
  const serialsOf = (rows: { serialNumber: string }[]) =>
    rows.map((r) => labelOf[r.serialNumber] ?? r.serialNumber).sort()

  const model = async (id: string, slug: string) => {
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, published_at, status)
       VALUES ($1, $2, $3, 10, 'x', $4, now() - interval '1 day', 'ACTIVE')`,
      [id, `Modelo ${slug}`, categoryId, slug]
    )
    await ds.query(
      `INSERT INTO product_model_images (id, product_model_id, url, position) VALUES ($1, $2, 'http://x/y.jpg', 0)`,
      [randomUUID(), id]
    )
  }
  const piece = async (
    modelId: string,
    serial: string,
    status: string,
    inInventory = false
  ) => {
    const id = randomUUID()
    idOf[serial] = id
    const realSerial = `0126A-AA-AAA-${String(++counter).padStart(3, '0')}`
    labelOf[realSerial] = serial
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1, $2, $3, $4, 10, 30, $5, '2020-01-01')`,
      [id, realSerial, modelId, batchId, status]
    )
    if (inInventory) {
      await ds.query(
        `INSERT INTO inventory_products (reseller_id, product_id) VALUES ($1, $2)`,
        [resellerId, id]
      )
    }
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity,
      ProductModelMergeTypeOrmEntity,
      CategoryTypeOrmEntity,
      BatchTypeOrmEntity,
      SaleTypeOrmEntity,
      CustomerTypeOrmEntity,
      InventoryProductTypeOrmEntity,
      InventoryTypeOrmEntity,
      UserTypeOrmEntity,
      SupplierTypeOrmEntity,
      ReturnTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
    productRepo = new ProductTypeOrmRepository(productOrm())
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Anéis', 'ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1, 'Fornecedor', '11999999999')`,
      [supplierId]
    )
    await ds.query(
      `INSERT INTO batches (id, arrival_date, supplier_id) VALUES ($1, '2020-01-01', $2)`,
      [batchId, supplierId]
    )
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in, lat, lng)
       VALUES ($1, 'Rev', 'X', '11912345678', $2, 'x', 'RESELLER', 'Rua', 'ACTIVE', true, -23.5, -46.6)`,
      [resellerId, `${resellerId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO inventories (reseller_id, product_ids) VALUES ($1, '{}')`,
      [resellerId]
    )

    // Um modelo com uma peça em cada um dos seis estados; as com a revendedora
    // (inclusive as de estado novo, que "vazaram" para o inventário) ficam nele.
    await model(baseModel, 'base')
    for (const status of ALL_STATES) {
      await piece(baseModel, `S-${status}`, status, true)
    }
    // Um modelo por estado novo, só com ele (visível a catálogo/pedidos só se contasse).
    for (const status of NEW_STATES) {
      onlyModel[status] = randomUUID()
      await model(onlyModel[status], `so-${status.toLowerCase()}`)
      await piece(onlyModel[status], `ONLY-${status}`, status, true)
    }
  })
  afterAll(async () => drop?.())

  describe('KPIs do admin', () => {
    it('total-products-in-stock: só IN_STOCK', async () => {
      expect(await totalProductsInStock(productOrm(), noParams)).toBe(1)
    })
    it('products-in-stock: só IN_STOCK', async () => {
      const rows = await productsInStock(productOrm(), noParams)
      expect(serialsOf(rows)).toEqual(['S-IN_STOCK'])
    })
    it('products-in-stock-for-more-than-x-days (estoque ocioso): só IN_STOCK', async () => {
      const rows = await productsInStockForMoreThanXDays(
        productOrm(),
        1,
        noParams
      )
      expect(serialsOf(rows)).toEqual(['S-IN_STOCK'])
    })
    it('total-products-in-stock-for-more-than-x-days: só IN_STOCK', async () => {
      expect(
        await totalProductsInStockForMoreThanXDays(productOrm(), 1, noParams)
      ).toBe(1)
    })
    it('products-in-stock-for-more-than-x-days-by-model: só IN_STOCK', async () => {
      const rows = await productsInStockForMoreThanXDaysByModel(productOrm(), 1)
      expect(rows.reduce((acc, r) => acc + Number(r.count), 0)).toBe(1)
    })
    it('total-products-with-resellers: só ASSIGNED', async () => {
      expect(await totalProductsWithResellers(productOrm(), noParams)).toBe(1)
    })
    it('products-with-resellers: só ASSIGNED', async () => {
      const rows = await productsWithResellers(productOrm(), noParams)
      expect(serialsOf(rows)).toEqual(['S-ASSIGNED'])
    })
  })

  describe('KPIs da revendedora (peças dos estados novos no inventário dela)', () => {
    it('current-inventory: só ASSIGNED', async () => {
      const repo = new InventoryReadTypeormRepository(
        productOrm(),
        ds.getRepository(ProductModelTypeOrmEntity)
      )
      const res = await repo.currentInventory(resellerId as never, noParams)
      const serials = serialsOf(res.flatMap((m) => m.products))
      expect(serials).toEqual(['S-ASSIGNED'])
      expect(res.reduce((acc, m) => acc + m.quantity, 0)).toBe(1)
    })
    it('stale-products-count (estoque parado da revendedora): só ASSIGNED', async () => {
      // Romaneio antigo cobrindo todas as peças: sem ele a data é NULL e nada
      // seria "parado", o que tornaria a prova vazia. O romaneio vive só neste
      // teste (removido no finally): nenhum outro teste depende da ordem.
      const shipmentId = randomUUID()
      await ds.query(
        `INSERT INTO shipments (id, reseller_id, product_ids, status, created_at)
         VALUES ($1, $2, $3, 'DELIVERED', '2020-01-02')`,
        [shipmentId, resellerId, Object.values(idOf)]
      )
      try {
        const repo = new ProductReadTypeormRepository(
          productOrm(),
          ds.getRepository(ProductModelTypeOrmEntity),
          ds.getRepository(SaleTypeOrmEntity)
        )
        expect(await repo.staleProductsCount(resellerId as never, 1)).toBe(1)
      } finally {
        await ds.query(`DELETE FROM shipments WHERE id = $1`, [shipmentId])
      }
    })
    it('products-with-longest-time-in-inventory: só ASSIGNED', async () => {
      const repo = new ProductReadTypeormRepository(
        productOrm(),
        ds.getRepository(ProductModelTypeOrmEntity),
        ds.getRepository(SaleTypeOrmEntity)
      )
      const rows = await repo.productsWithLongestTimeInInventory(
        resellerId as never,
        noParams
      )
      expect(serialsOf(rows)).toEqual(['S-ASSIGNED'])
    })
  })

  describe('Catálogo, preços por modelo e orders', () => {
    it('catálogo: modelo cujas peças estão só em estado novo não aparece; o base aparece', async () => {
      const repo = new CatalogTypeOrmQueryRepository(ds)
      const { items } = await repo.list({ page: 1, limit: 50 } as never)
      const slugs = items.map((i) => i.slug)
      expect(slugs).toContain('base')
      for (const status of NEW_STATES) {
        expect(slugs).not.toContain(`so-${status.toLowerCase()}`)
      }
    })
    it('preços por modelo: inStockCount conta só IN_STOCK e ASSIGNED', async () => {
      const query = new ProductModelPriceTypeOrmQuery(
        ds.getRepository(ProductModelTypeOrmEntity)
      )
      const rows = new Map((await query.findAll()).map((r) => [r.modelId, r]))
      expect(rows.get(baseModel)?.inStockCount).toBe(2)
      for (const status of NEW_STATES) {
        expect(rows.get(onlyModel[status])?.inStockCount).toBe(0)
      }
    })
    it('orders (rota real): modelo só com peça em estado novo no inventário cai na administração', async () => {
      const repo = new OrderTypeOrmRepository(ds)
      const route = async (productModelId: string) => {
        const customerId = randomUUID()
        await ds.query(
          `INSERT INTO customers (id, name, phone) VALUES ($1, 'Cliente', '11987654321')`,
          [customerId]
        )
        const r = await repo.routeAndCreate({
          customerId: customerId as never,
          lines: [
            {
              productModelId: productModelId as never,
              quantity: 1,
              unitPrice: '10.00'
            }
          ],
          customerCoords: { lat: -23.5, lng: -46.6 },
          radiusKm: 50,
          tieBandKm: 1,
          idempotencyWindowMs: 600_000
        })
        return r.order.resellerId
      }
      expect(await route(baseModel)).toBe(resellerId)
      for (const status of NEW_STATES) {
        expect(await route(onlyModel[status])).toBeNull()
      }
    })
  })

  describe('Repositório de peças', () => {
    it('findByStatus(IN_STOCK) (venda admin) devolve só IN_STOCK', async () => {
      const ids = (await productRepo.findByStatus(ProductStatus.IN_STOCK)).map(
        (p) => p.id as string
      )
      expect(ids).toContain(idOf['S-IN_STOCK'])
      for (const status of NEW_STATES) {
        expect(ids).not.toContain(idOf[`S-${status}`])
        expect(ids).not.toContain(idOf[`ONLY-${status}`])
      }
    })
    it('findPage com status=QUARANTINE|AT_SUPPLIER|LOST (filtro da tela de peças) devolve exatamente essas peças', async () => {
      const page = await productRepo.findPage({
        status: NEW_STATES,
        limit: 100
      } as never)
      const ids = page.items.map((p) => p.id as string).sort()
      const expected = NEW_STATES.flatMap((st) => [
        idOf[`S-${st}`],
        idOf[`ONLY-${st}`]
      ]).sort()
      expect(ids).toEqual(expected)
      expect(page.total).toBe(expected.length)
    })
    it('findManyByIds(..., [ASSIGNED]) (venda da revendedora) não devolve estado novo', async () => {
      const found = await productRepo.findManyByIds(
        Object.values(idOf) as never,
        [ProductStatus.ASSIGNED]
      )
      expect(found.map((p) => p.id as string)).toEqual([idOf['S-ASSIGNED']])
    })
  })
})
