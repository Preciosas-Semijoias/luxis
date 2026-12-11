import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { ProductModelPriceTypeOrmQuery } from '@/shared/infra/persistence/typeorm/product-model/product-model-price.typeorm-query'
import { ProductReadTypeormRepository } from '@/shared/infra/persistence/typeorm/kpi/reseller/product-read.typeorm.repository'
import { InventoryReadTypeormRepository } from '@/shared/infra/persistence/typeorm/kpi/reseller/inventory-read.typeorm.repository'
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
 * Respostas reais (revendedora e catálogo público) com ocorrências no banco:
 * nunca trazem campo de ocorrência e nunca listam peça em QUARANTINE,
 * AT_SUPPLIER ou LOST. Complementa test/unit/quality/quality-leak.spec.ts
 * (contrato OpenAPI). Postgres real:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality/leak --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

const FORBIDDEN = [
  'rebathCost',
  'rebath_cost',
  'refundAmount',
  'refund_amount',
  'supplierCost',
  'supplier_cost',
  'exchangeProductId',
  'exchange_product_id',
  'occurrence',
  'quality_occurrences',
  'daysAtSupplier'
]

d(
  'Vazamento de ocorrências nas respostas de revendedora e catálogo (Postgres real)',
  () => {
    let ds: DataSource
    let drop: () => Promise<void>
    const productOrm = () => ds.getRepository(ProductTypeOrmEntity)
    const categoryId = randomUUID()
    const supplierId = randomUUID()
    const batchId = randomUUID()
    const resellerId = randomUUID()
    const modelId = randomUUID()
    const mixedModel = randomUUID()
    const outModel = randomUUID()
    const noParams = {} as never
    const serials: Record<string, string> = {}
    let counter = 0

    const piece = async (
      label: string,
      status: string,
      occurrence?: string,
      opts: { model?: string; price?: number; inventory?: boolean } = {}
    ) => {
      const id = randomUUID()
      const serial = `0126A-AA-AAA-${String(++counter).padStart(3, '0')}`
      serials[label] = serial
      await ds.query(
        `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1, $2, $3, $4, 10, $6, $5, '2020-01-01')`,
        [id, serial, opts.model ?? modelId, batchId, status, opts.price ?? 30]
      )
      if (opts.inventory !== false) {
        await ds.query(
          `INSERT INTO inventory_products (reseller_id, product_id) VALUES ($1, $2)`,
          [resellerId, id]
        )
      }
      if (occurrence) {
        await ds.query(
          `INSERT INTO quality_occurrences
           (id, product_id, reason, origin, status, outcome, rebath_cost, refund_amount, opened_by, closed_at)
         VALUES ($1, $2, 'DAMAGE', 'ARRIVAL', $3::quality_occurrences_status_enum, $4, 7.77, 3.33, $5,
                 CASE WHEN $3::text = 'OPEN' THEN NULL ELSE now() END)`,
          [
            randomUUID(),
            id,
            occurrence === 'OPEN' ? 'OPEN' : 'CLOSED',
            occurrence === 'OPEN' ? null : occurrence,
            randomUUID()
          ]
        )
      }
    }
    const expectClean = (response: unknown) => {
      const json = JSON.stringify(response)
      for (const key of FORBIDDEN) expect(json).not.toContain(key)
      for (const label of ['QUARANTINE', 'AT_SUPPLIER', 'LOST']) {
        expect(json).not.toContain(serials[label])
      }
      expect(json).not.toContain('7.77')
      expect(json).not.toContain('3.33')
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
      await ds.query(
        `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, published_at, status)
       VALUES ($1, 'Modelo', $2, 10, 'x', 'modelo', now() - interval '1 day', 'ACTIVE')`,
        [modelId, categoryId]
      )
      await ds.query(
        `INSERT INTO product_model_images (id, product_model_id, url, position) VALUES ($1, $2, 'http://x/y.jpg', 0)`,
        [randomUUID(), modelId]
      )
      // Modelo MISTO: 2 peças vendáveis (30) e 3 fora do estoque (preço 999).
      // Modelo SÓ-FORA: publicado, com imagem, só com peças fora do estoque.
      for (const [id, slug] of [
        [mixedModel, 'misto'],
        [outModel, 'so-fora']
      ]) {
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
      const mixed = { model: mixedModel, inventory: false }
      await piece('M_IN_STOCK', ProductStatus.IN_STOCK, undefined, mixed)
      await piece('M_ASSIGNED', ProductStatus.ASSIGNED, undefined, mixed)
      for (const status of ['QUARANTINE', 'AT_SUPPLIER', 'LOST']) {
        await piece(`M_${status}`, status, undefined, {
          ...mixed,
          price: 999
        })
        await piece(`O_${status}`, status, undefined, {
          model: outModel,
          inventory: false,
          price: 999
        })
      }
      // Peças vendáveis: uma com ocorrência passada (rebanho, custos sensíveis).
      await piece('ASSIGNED_REBATHED', ProductStatus.ASSIGNED, 'REBATHED')
      await piece('IN_STOCK_REFUNDED', ProductStatus.IN_STOCK, 'REFUNDED')
      await piece('ASSIGNED_PLAIN', ProductStatus.ASSIGNED)
      // Peças fora do estoque vendável, com ocorrência aberta/fechada.
      await piece('QUARANTINE', ProductStatus.QUARANTINE, 'OPEN')
      await piece('AT_SUPPLIER', ProductStatus.AT_SUPPLIER, 'OPEN')
      await piece('LOST', ProductStatus.LOST, 'UNRESOLVED_LOSS')
    })
    afterAll(async () => drop?.())

    it('o detector enxerga as ocorrências no banco (prova não é vazia)', async () => {
      const rows = await ds.query(
        `SELECT rebath_cost, refund_amount FROM quality_occurrences`
      )
      expect(rows).toHaveLength(5)
      expect(JSON.stringify(rows)).toContain('7.77')
    })

    it('inventário atual da revendedora: sem dado de ocorrência e sem peça fora do estoque', async () => {
      const repo = new InventoryReadTypeormRepository(
        productOrm(),
        ds.getRepository(ProductModelTypeOrmEntity)
      )
      const res = await repo.currentInventory(resellerId as never, noParams)
      const json = JSON.stringify(res)
      expect(json).toContain(serials.ASSIGNED_REBATHED)
      expect(json).toContain(serials.ASSIGNED_PLAIN)
      expectClean(res)
      // contagem DENTRO dos itens: só as 2 peças ASSIGNED do inventário
      // (as de QUARANTINE/AT_SUPPLIER/LOST que vazaram para lá não contam)
      const pieces = res.flatMap((m) => m.products)
      expect(pieces.map((p) => p.serialNumber).sort()).toEqual(
        [serials.ASSIGNED_REBATHED, serials.ASSIGNED_PLAIN].sort()
      )
      expect(res.reduce((acc, m) => acc + m.quantity, 0)).toBe(2)
    })

    it('peças há mais tempo no inventário: limpo', async () => {
      const repo = new ProductReadTypeormRepository(
        productOrm(),
        ds.getRepository(ProductModelTypeOrmEntity),
        ds.getRepository(SaleTypeOrmEntity)
      )
      const rows = await repo.productsWithLongestTimeInInventory(
        resellerId as never,
        noParams
      )
      expect(JSON.stringify(rows)).toContain(serials.ASSIGNED_REBATHED)
      expectClean(rows)
    })

    it('catálogo público (lista e detalhe): limpo', async () => {
      const repo = new CatalogTypeOrmQueryRepository(ds)
      const list = await repo.list({ page: 1, limit: 50 } as never)
      expect(list.items.map((i) => i.slug)).toContain('modelo')
      expectClean(list)
      const detail = await repo.findBySlug('modelo')
      expect(detail).not.toBeNull()
      expectClean(detail)
    })

    it('preços por modelo (admin/site): não carrega custo de ocorrência', async () => {
      const rows = await new ProductModelPriceTypeOrmQuery(
        ds.getRepository(ProductModelTypeOrmEntity)
      ).findAll()
      expectClean(rows)
    })

    it('repositório de peças da venda da revendedora: sem peça fora do estoque', async () => {
      const repo = new ProductTypeOrmRepository(productOrm())
      const ids = (await ds.query(
        `SELECT id, serial_number FROM products`
      )) as { id: string; serial_number: string }[]
      const found = await repo.findManyByIds(ids.map((r) => r.id) as never, [
        ProductStatus.ASSIGNED
      ])
      const json = JSON.stringify(found)
      expect(json).toContain(serials.ASSIGNED_REBATHED)
      expectClean(found)
    })

    it('catálogo: modelo publicado só com peças fora do estoque some; o misto aparece', async () => {
      const repo = new CatalogTypeOrmQueryRepository(ds)
      const { items } = await repo.list({ page: 1, limit: 50 } as never)
      const slugs = items.map((i) => i.slug)
      expect(slugs).toContain('misto')
      expect(slugs).not.toContain('so-fora')
      // o item do modelo misto não carrega contagem nem preço de peça fora do estoque
      expect(
        JSON.stringify(items.find((i) => i.slug === 'misto'))
      ).not.toContain('999')
      expect(await repo.findBySlug('so-fora')).toBeNull()
      expect((await repo.featured(50)).map((i) => i.slug)).not.toContain(
        'so-fora'
      )
    })

    it('preços por modelo: quantidade e faixa do modelo misto ignoram as peças fora do estoque', async () => {
      const rows = await new ProductModelPriceTypeOrmQuery(
        ds.getRepository(ProductModelTypeOrmEntity)
      ).findAll()
      const mixed = rows.find((r) => r.modelId === mixedModel)
      expect(mixed?.inStockCount).toBe(2)
      expect(mixed?.minPrice).toBe(30)
      expect(mixed?.maxPrice).toBe(30)
      expect(mixed?.prices.reduce((n, p) => n + p.quantity, 0)).toBe(2)
      // Modelo só com peças fora: nada em estoque.
      expect(rows.find((r) => r.modelId === outModel)?.inStockCount).toBe(0)
    })
  }
)
