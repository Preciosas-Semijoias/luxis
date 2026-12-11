import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { InventoryReadTypeormRepository } from '@/shared/infra/persistence/typeorm/kpi/reseller/inventory-read.typeorm.repository'
import { ProductReadTypeormRepository } from '@/shared/infra/persistence/typeorm/kpi/reseller/product-read.typeorm.repository'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product/product.typeorm.repository'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { ProductModelPriceTypeOrmQuery } from '@/shared/infra/persistence/typeorm/product-model/product-model-price.typeorm-query'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SaleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/sale/sale.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { buildSpecsUseCases } from './specs-fixture'

/**
 * Respostas reais (revendedora, estoque, venda, catálogo público) com combinado,
 * laudo, conferência e peso por peça gravados: nada disso aparece. Complementa
 * test/unit/specs/specs-leak.spec.ts (contrato OpenAPI). Postgres real:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/specs/specs-leak --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

const FORBIDDEN = [
  'agreedWeightG',
  'agreed_weight_g',
  'agreedPlating',
  'agreed_plating',
  'agreedBaseMetal',
  'declaredPlating',
  'declared_plating',
  'declaredBaseMetal',
  'reportRef',
  'report_ref',
  'evaluation',
  'measuredWeightG',
  'measured_weight_g',
  'measuredAvgWeightG',
  'weightTolerancePct',
  'conferredAt',
  // valores sentinela gravados
  'LAUDO-SEGREDO-77',
  '2.357',
  '1.234'
]

d(
  'Combinado, laudo e conferência não vazam nas respostas reais (Postgres real)',
  () => {
    let ds: DataSource
    let drop: () => Promise<void>
    const categoryId = randomUUID()
    const resellerId = randomUUID()
    const modelId = randomUUID()
    const noParams = {} as never
    const serials: string[] = []

    const expectClean = (response: unknown) => {
      const json = JSON.stringify(response)
      for (const key of FORBIDDEN) expect(json).not.toContain(key)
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
      const supplierId = randomUUID()
      const batchId = randomUUID()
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
      for (let i = 1; i <= 3; i++) {
        const id = randomUUID()
        const serial = `0126A-AA-AAA-${String(i).padStart(3, '0')}`
        serials.push(serial)
        await ds.query(
          `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at, measured_weight_g)
         VALUES ($1, $2, $3, $4, 10, 30, $5, '2020-01-01', $6)`,
          [
            id,
            serial,
            modelId,
            batchId,
            i === 1 ? ProductStatus.IN_STOCK : ProductStatus.ASSIGNED,
            i === 2 ? 2.357 : null
          ]
        )
        if (i > 1) {
          await ds.query(
            `INSERT INTO inventory_products (reseller_id, product_id) VALUES ($1, $2)`,
            [resellerId, id]
          )
        }
      }
      // combinado + conferência com laudo, valores sentinela
      const uc = buildSpecsUseCases(ds)
      await uc.upsertSpec.execute(modelId as never, supplierId as never, {
        agreedWeightG: 1.234,
        agreedPlatingMilesimos: 3,
        agreedBaseMetal: 'BRASS' as never
      })
      await uc.upsertItem.execute(batchId as never, modelId as never, {
        measuredAvgWeightG: 1.1,
        declaredPlatingMilesimos: 2,
        reportRef: 'LAUDO-SEGREDO-77'
      })
    })
    afterAll(async () => drop?.())

    it('o detector enxerga os dados no banco (prova não é vazia)', async () => {
      const [i] = await ds.query(`SELECT * FROM batch_item_specs`)
      expect(JSON.stringify(i)).toContain('LAUDO-SEGREDO-77')
      const [p] = await ds.query(
        `SELECT measured_weight_g FROM products WHERE measured_weight_g IS NOT NULL`
      )
      expect(String(p.measured_weight_g)).toBe('2.357')
    })

    it('inventário atual e peças mais antigas da revendedora: limpos', async () => {
      const inv = await new InventoryReadTypeormRepository(
        ds.getRepository(ProductTypeOrmEntity),
        ds.getRepository(ProductModelTypeOrmEntity)
      ).currentInventory(resellerId as never, noParams)
      expect(JSON.stringify(inv)).toContain(serials[1])
      expectClean(inv)
      const old = await new ProductReadTypeormRepository(
        ds.getRepository(ProductTypeOrmEntity),
        ds.getRepository(ProductModelTypeOrmEntity),
        ds.getRepository(SaleTypeOrmEntity)
      ).productsWithLongestTimeInInventory(resellerId as never, noParams)
      expect(JSON.stringify(old)).toContain(serials[1])
      expectClean(old)
    })

    it('peças de venda, romaneio e devolução (repositório de peças): limpas', async () => {
      const repo = new ProductTypeOrmRepository(
        ds.getRepository(ProductTypeOrmEntity)
      )
      const ids = (
        (await ds.query(`SELECT id FROM products`)) as { id: string }[]
      ).map((r) => r.id)
      const found = await repo.findManyByIds(ids as never, [
        ProductStatus.ASSIGNED,
        ProductStatus.IN_STOCK
      ])
      expect(found.length).toBe(3)
      expectClean(found)
    })

    it('catálogo público (lista, destaque e detalhe) e preços por modelo: limpos', async () => {
      const repo = new CatalogTypeOrmQueryRepository(ds)
      const list = await repo.list({ page: 1, limit: 50 } as never)
      expect(list.items.map((i) => i.slug)).toContain('modelo')
      expectClean(list)
      expectClean(await repo.featured(50))
      const detail = await repo.findBySlug('modelo')
      expect(detail).not.toBeNull()
      expectClean(detail)
      expectClean(
        await new ProductModelPriceTypeOrmQuery(
          ds.getRepository(ProductModelTypeOrmEntity)
        ).findAll()
      )
    })
  }
)
