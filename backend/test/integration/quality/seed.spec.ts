import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { SUPPLIER_OVERDUE_DAYS } from '@/modules/quality/domain/services/supplier-overdue'
import { seedQuality } from '@/shared/infra/database/seeds/quality.seed'
import { buildQualityUseCases } from '@/shared/infra/database/seeds/quality.seed'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'

/**
 * Seed de qualidade contra Postgres real (casos de uso de verdade):
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/quality/seed --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('seed de qualidade (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const supplierIds: UUID[] = []
  const modelIds: string[] = []
  let before: Record<string, number>
  let stockPerModelBefore: Map<string, number>

  const rows = <T = Record<string, string>>(
    sql: string,
    args: unknown[] = []
  ) => ds.query(sql, args) as Promise<T[]>
  const count = async (sql: string) => Number((await rows(sql))[0].n)

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity,
      ProductModelMergeTypeOrmEntity,
      CategoryTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
    const categoryId = randomUUID()
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, 'Anéis', 'ACTIVE')`,
      [categoryId]
    )
    for (let m = 0; m < 8; m++) {
      const id = randomUUID()
      modelIds.push(id)
      await ds.query(
        `INSERT INTO product_models (id, name, identity_key, category_id, suggested_price, photo_url, slug, published_at, status)
         VALUES ($1, $2, $3, $4, 30, 'x', $5, now() - interval '1 day', 'ACTIVE')`,
        [id, `Modelo ${m}`, `modelo ${m}`, categoryId, `modelo-${m}`]
      )
      await ds.query(
        `INSERT INTO product_model_images (id, product_model_id, url, position) VALUES ($1, $2, 'http://x/y.jpg', 0)`,
        [randomUUID(), id]
      )
    }
    let serial = 0
    for (const name of ['Fornecedor 0', 'Fornecedor 1', 'Fornecedor 2']) {
      const supplierId = randomUUID() as UUID
      supplierIds.push(supplierId)
      await ds.query(
        `INSERT INTO suppliers (id, name, phone) VALUES ($1, $2, '11999999999')`,
        [supplierId, name]
      )
      const batchId = randomUUID()
      await ds.query(
        `INSERT INTO batches (id, supplier_id, arrival_date) VALUES ($1, $2, '2026-08-01')`,
        [batchId, supplierId]
      )
      for (const modelId of modelIds) {
        for (let n = 0; n < 8; n++) {
          serial += 1
          await ds.query(
            `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
             VALUES ($1, $2, $3, $4, $5, 90, 'IN_STOCK')`,
            [
              randomUUID(),
              `0826A-BR-BGO-${String(serial).padStart(3, '0')}`,
              modelId,
              batchId,
              20 + (serial % 40)
            ]
          )
        }
      }
    }
    before = Object.fromEntries(
      (
        await rows<{ status: string; n: string }>(
          `SELECT status, count(*) n FROM products GROUP BY 1`
        )
      ).map((r) => [r.status, Number(r.n)])
    )
    stockPerModelBefore = new Map(
      (
        await rows<{ model_id: string; n: string }>(
          `SELECT model_id, count(*) n FROM products WHERE status='IN_STOCK' GROUP BY 1`
        )
      ).map((r) => [r.model_id, Number(r.n)])
    )
    await seedQuality({
      ds,
      userId: randomUUID() as UUID,
      supplierIds,
      daysAgo: (n) => {
        const dt = new Date()
        dt.setDate(dt.getDate() - n)
        dt.setHours(12, 0, 0, 0)
        return dt
      },
      ...buildQualityUseCases(ds)
    })
  })
  afterAll(async () => drop?.())

  const ctx = () => ({
    ds,
    userId: randomUUID() as UUID,
    supplierIds,
    daysAgo: (n: number) => {
      const dt = new Date()
      dt.setDate(dt.getDate() - n)
      dt.setHours(12, 0, 0, 0)
      return dt
    },
    ...buildQualityUseCases(ds)
  })

  it('rodar de novo não duplica nada: a guarda avisa e o banco fica igual', async () => {
    const snapshot = async () => [
      await count(`SELECT count(*) n FROM quality_occurrences`),
      await count(`SELECT count(*) n FROM supplier_dispatches`),
      await count(`SELECT count(*) n FROM supplier_dispatch_items`),
      await count(`SELECT count(*) n FROM products`)
    ]
    const before = await snapshot()
    const again = await seedQuality(ctx())
    expect(again.skipped).toMatch(/já existem/)
    expect(again).toMatchObject({ occurrences: 0, dispatches: 0, pieces: 0 })
    expect(await snapshot()).toEqual(before)
  })

  it('volume pequeno (SEED_SCALE=small): cria o próprio estoque mínimo em vez de pular', async () => {
    const small = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ])
    try {
      const ids: UUID[] = []
      for (const name of ['A', 'B', 'C']) {
        const id = randomUUID() as UUID
        ids.push(id)
        await small.ds.query(
          `INSERT INTO suppliers (id, name, phone) VALUES ($1, $2, '11999999999')`,
          [id, name]
        )
      }
      const result = await seedQuality({
        ...ctx(),
        ds: small.ds,
        supplierIds: ids,
        ...buildQualityUseCases(small.ds)
      })
      expect(result.skipped).toBeUndefined()
      expect(result.occurrences).toBeGreaterThan(0)
      expect(
        Number(
          (
            await small.ds.query(`SELECT count(*) n FROM quality_occurrences`)
          )[0].n
        )
      ).toBeGreaterThanOrEqual(result.occurrences)
      const names: { name: string }[] = await small.ds.query(
        `SELECT DISTINCT m.name FROM product_models m`
      )
      expect(names.every((n) => n.name.startsWith('Seed '))).toBe(true)
    } finally {
      await small.drop()
    }
  })

  it('uma ocorrência por estado e por desfecho', async () => {
    const byStatus = await rows<{ status: string }>(
      `SELECT DISTINCT status FROM quality_occurrences`
    )
    expect(byStatus.map((r) => r.status).sort()).toEqual([
      'CANCELLED',
      'CLOSED',
      'OPEN'
    ])
    const outcomes = await rows<{ outcome: string }>(
      `SELECT DISTINCT outcome FROM quality_occurrences WHERE outcome IS NOT NULL`
    )
    expect(outcomes.map((r) => r.outcome).sort()).toEqual([
      'EXCHANGED',
      'REBATHED',
      'REFUNDED',
      'UNRESOLVED_LOSS'
    ])
  })

  it('rebanho com custo e reembolso parcial (0 < reembolso < custo da peça)', async () => {
    expect(
      await count(
        `SELECT count(*) n FROM quality_occurrences WHERE outcome='REBATHED' AND rebath_cost > 0`
      )
    ).toBeGreaterThan(0)
    expect(
      await count(
        `SELECT count(*) n FROM quality_occurrences o JOIN products p ON p.id=o.product_id
          WHERE o.outcome='REFUNDED' AND o.refund_amount > 0 AND o.refund_amount < p.unit_cost`
      )
    ).toBeGreaterThan(0)
  })

  it('remessa SENT com mais de 30 dias e CLOSED com pendentes', async () => {
    expect(
      await count(
        `SELECT count(*) n FROM supplier_dispatches
          WHERE status='SENT' AND sent_at < timezone('UTC', now()) - interval '${SUPPLIER_OVERDUE_DAYS} days'`
      )
    ).toBeGreaterThan(0)
    expect(
      await count(
        `SELECT count(DISTINCT d.id) n FROM supplier_dispatches d
           JOIN supplier_dispatch_items i ON i.dispatch_id=d.id
          WHERE d.status='CLOSED' AND i.returned_at IS NULL`
      )
    ).toBeGreaterThan(0)
  })

  it('peças pendentes seguem AT_SUPPLIER com ocorrência OPEN e dias do primeiro envio', async () => {
    const pending = await rows<{ status: string; days: number }>(
      `SELECT p.status, (timezone('UTC', now())::date - min(i.sent_at)::date) days
         FROM quality_occurrences o
         JOIN products p ON p.id=o.product_id
         JOIN supplier_dispatch_items i ON i.occurrence_id=o.id
        WHERE o.status='OPEN' AND i.sent_at IS NOT NULL
        GROUP BY o.id, p.status`
    )
    expect(pending.length).toBeGreaterThan(0)
    expect(pending.every((r) => r.status === 'AT_SUPPLIER')).toBe(true)
    expect(Math.max(...pending.map((r) => Number(r.days)))).toBeGreaterThan(
      SUPPLIER_OVERDUE_DAYS
    )
  })

  it('há fornecedor sem ocorrências', async () => {
    expect(
      await count(
        `SELECT count(*) n FROM suppliers s WHERE NOT EXISTS (
           SELECT 1 FROM quality_occurrences o
             JOIN products p ON p.id=o.product_id
             JOIN batches b ON b.id=p.batch_id
            WHERE b.supplier_id=s.id)`
      )
    ).toBeGreaterThan(0)
  })

  it('estados novos aparecem nas peças e nenhum deles entra no catálogo', async () => {
    const after = Object.fromEntries(
      (
        await rows<{ status: string; n: string }>(
          `SELECT status, count(*) n FROM products GROUP BY 1`
        )
      ).map((r) => [r.status, Number(r.n)])
    )
    for (const s of ['QUARANTINE', 'AT_SUPPLIER', 'LOST']) {
      expect(after[s]).toBeGreaterThan(0)
    }
    // nenhuma peça nasceu de troca fora de IN_STOCK, e nasceu uma (a troca)
    expect(
      await count(
        `SELECT count(*) n FROM products p
          WHERE p.id IN (SELECT exchange_product_id FROM quality_occurrences)
            AND p.status <> 'IN_STOCK'`
      )
    ).toBe(0)
    expect(
      after.IN_STOCK + after.QUARANTINE + after.AT_SUPPLIER + after.LOST
    ).toBe((before.IN_STOCK ?? 0) + 1)
  })

  it('catálogo público (consulta real): peça QUARANTINE/AT_SUPPLIER/LOST não conta nem lista', async () => {
    const repo = new CatalogTypeOrmQueryRepository(ds)
    // Controle: os modelos do seed seguem listados (têm IN_STOCK).
    const list = await repo.list({ page: 1, limit: 50 } as never)
    const slugs = list.items.map((i) => i.slug)
    for (let m = 0; m < modelIds.length; m++) {
      expect(slugs).toContain(`modelo-${m}`)
    }
    // Um modelo só com peças em estado novo (um por estado) nunca aparece.
    const category = (await rows(`SELECT id FROM categories LIMIT 1`))[0].id
    const batch = (await rows(`SELECT id FROM batches LIMIT 1`))[0].id
    let n = 900
    for (const status of ['QUARANTINE', 'AT_SUPPLIER', 'LOST']) {
      const id = randomUUID()
      const slug = `so-${status.toLowerCase()}`
      await ds.query(
        `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, published_at, status)
         VALUES ($1, $2, $3, 30, 'x', $4, now() - interval '1 day', 'ACTIVE')`,
        [id, `Modelo ${slug}`, category, slug]
      )
      await ds.query(
        `INSERT INTO product_model_images (id, product_model_id, url, position) VALUES ($1, $2, 'http://x/y.jpg', 0)`,
        [randomUUID(), id]
      )
      for (let k = 0; k < 2; k++) {
        n += 1
        await ds.query(
          `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
           VALUES ($1, $2, $3, $4, 20, 90, $5)`,
          [randomUUID(), `0826A-BR-BGO-${n}`, id, batch, status]
        )
      }
      expect(await repo.findBySlug(slug)).toBeNull()
    }
    const again = await repo.list({ page: 1, limit: 50 } as never)
    expect(again.items.filter((i) => i.slug.startsWith('so-'))).toHaveLength(0)
    expect(again.items.map((i) => i.slug).sort()).toEqual([...slugs].sort())
  })

  it('nenhum modelo perde todo o estoque por causa do seed', async () => {
    const stock = await rows<{ model_id: string; n: string }>(
      `SELECT model_id, count(*) n FROM products WHERE status='IN_STOCK' GROUP BY 1`
    )
    const map = new Map(stock.map((r) => [r.model_id, Number(r.n)]))
    // conta exata por modelo: estoque depois = antes - peças reservadas que não
    // voltaram ao estoque + peças nascidas de troca
    const leftStock = new Map(
      (
        await rows<{ model_id: string; n: string }>(
          `SELECT model_id, count(*) n FROM products
            WHERE status <> 'IN_STOCK' AND id IN (SELECT product_id FROM quality_occurrences)
            GROUP BY 1`
        )
      ).map((r) => [r.model_id, Number(r.n)])
    )
    const born = new Map(
      (
        await rows<{ model_id: string; n: string }>(
          `SELECT model_id, count(*) n FROM products
            WHERE id IN (SELECT exchange_product_id FROM quality_occurrences)
            GROUP BY 1`
        )
      ).map((r) => [r.model_id, Number(r.n)])
    )
    for (const [modelId, n] of stockPerModelBefore) {
      expect(map.get(modelId) ?? 0).toBeGreaterThan(0)
      expect(map.get(modelId) ?? 0).toBe(
        n - (leftStock.get(modelId) ?? 0) + (born.get(modelId) ?? 0)
      )
    }
  })
})
