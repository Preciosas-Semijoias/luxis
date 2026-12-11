import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { buildCatalogSample } from '@/shared/infra/database/seeds/catalog.seed'
import {
  buildSpecsSeedUseCases,
  seedSpecs
} from '@/shared/infra/database/seeds/specs.seed'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { QualityOccurrenceTypeOrmRepository } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.repository'
import { SupplierDispatchItemTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch-item.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'
import { addBatch, addModel, addProduct, addSupplier } from './specs-fixture'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/integration/specs/seed --maxWorkers=1
 */
const d = pgEnabled ? describe : describe.skip

d('seed de especificações (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let supplierIds: UUID[]
  let catalogModel: UUID
  const user = randomUUID() as UUID
  const ctx = () => {
    const open = new OpenQualityOccurrenceUseCase(
      new QualityOccurrenceTypeOrmRepository(
        ds.getRepository(QualityOccurrenceTypeOrmEntity)
      )
    )
    return {
      ds,
      userId: user,
      supplierIds,
      daysAgo: (n: number) => new Date(Date.now() - n * 86_400_000),
      ...buildSpecsSeedUseCases(ds, open)
    }
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductTypeOrmEntity,
      ReturnTypeOrmEntity,
      SupplierTypeOrmEntity,
      BatchTypeOrmEntity,
      QualityOccurrenceTypeOrmEntity,
      SupplierDispatchTypeOrmEntity,
      SupplierDispatchItemTypeOrmEntity
    ]))
    supplierIds = []
    for (const n of ['S0', 'S1', 'S2'])
      supplierIds.push(await addSupplier(ds, n))
    for (const [s, sid] of supplierIds.entries()) {
      for (let k = 0; k < 6; k++) {
        const batch = await addBatch(ds, sid)
        const model = await addModel(ds, `Modelo ${s}-${k}`)
        for (let i = 0; i < 8; i++) await addProduct(ds, batch, model)
      }
    }
    const shared = await addModel(ds, 'Modelo Compartilhado')
    for (const sid of supplierIds.slice(0, 2)) {
      const batch = await addBatch(ds, sid)
      for (let i = 0; i < 8; i++) await addProduct(ds, batch, shared)
    }
    // modelo do catálogo (nome da amostra): o seed não pode tocá-lo
    catalogModel = await addModel(ds, buildCatalogSample()[0].name)
    const cb = await addBatch(ds, supplierIds[0])
    for (let i = 0; i < 8; i++) await addProduct(ds, cb, catalogModel)
  })
  afterAll(async () => drop?.())

  const count = async (sql: string) => Number((await ds.query(sql))[0].n)

  it('cria itens WITHIN, OUT (peso, banho, metal) e NOT_CONFERRED pelos casos de uso', async () => {
    const result = await seedSpecs(ctx())
    expect(result.skipped).toBeUndefined()
    const c = ctx()
    const statuses: string[] = []
    const reasons = new Set<string>()
    const batches: { id: UUID }[] = await ds.query(`SELECT id FROM batches`)
    for (const b of batches) {
      for (const item of await c.getItems.execute(b.id)) {
        statuses.push(item.evaluation.status)
        if (item.evaluation.status === 'OUT')
          for (const [k, v] of Object.entries(item.evaluation.criteria))
            if (v === 'OUT') reasons.add(k)
      }
    }
    expect(statuses).toContain('WITHIN')
    expect(statuses).toContain('OUT')
    expect(statuses).toContain('NOT_CONFERRED')
    expect(reasons).toEqual(new Set(['weight', 'plating', 'metal']))
  })

  it('o mesmo modelo tem combinado diferente em dois fornecedores', async () => {
    const rows: { model_id: string; n: string; d: string }[] = await ds.query(
      `SELECT model_id, count(*) n, count(DISTINCT agreed_weight_g) d
         FROM model_supplier_specs GROUP BY model_id HAVING count(*) >= 2`
    )
    expect(rows.length).toBeGreaterThan(0)
    expect(Number(rows[0].d)).toBeGreaterThan(1)
  })

  it('há peça com peso próprio e ocorrência OUT_OF_SPEC aberta', async () => {
    expect(
      await count(
        `SELECT count(*) n FROM products WHERE measured_weight_g IS NOT NULL`
      )
    ).toBeGreaterThan(0)
    expect(
      await count(
        `SELECT count(*) n FROM quality_occurrences WHERE reason = 'OUT_OF_SPEC' AND status = 'OPEN'`
      )
    ).toBeGreaterThan(0)
  })

  it('a ocorrência fora do combinado abre poucas peças (2 a 3), não o lote inteiro', async () => {
    expect(
      await count(
        `SELECT count(*) n FROM quality_occurrences WHERE reason = 'OUT_OF_SPEC'`
      )
    ).toBeLessThanOrEqual(3)
    expect(
      await count(
        `SELECT count(*) n FROM quality_occurrences WHERE reason = 'OUT_OF_SPEC'`
      )
    ).toBeGreaterThanOrEqual(2)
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
      for (const n of ['A', 'B', 'C']) ids.push(await addSupplier(small.ds, n))
      const open = new OpenQualityOccurrenceUseCase(
        new QualityOccurrenceTypeOrmRepository(
          small.ds.getRepository(QualityOccurrenceTypeOrmEntity)
        )
      )
      const result = await seedSpecs({
        ...ctx(),
        ds: small.ds,
        supplierIds: ids,
        ...buildSpecsSeedUseCases(small.ds, open)
      })
      expect(result.skipped).toBeUndefined()
      expect(result.items).toBeGreaterThanOrEqual(6)
      expect(result.occurrences).toBeGreaterThanOrEqual(2)
      expect(result.occurrences).toBeLessThanOrEqual(3)
    } finally {
      await small.drop()
    }
  })

  it('não toca o catálogo: modelo da amostra sem especificação e peças no estado original', async () => {
    expect(
      await count(
        `SELECT count(*) n FROM model_supplier_specs WHERE model_id = '${catalogModel}'`
      )
    ).toBe(0)
    expect(
      await count(
        `SELECT count(*) n FROM batch_item_specs WHERE model_id = '${catalogModel}'`
      )
    ).toBe(0)
    expect(
      await count(
        `SELECT count(*) n FROM products WHERE model_id = '${catalogModel}' AND (status <> 'IN_STOCK' OR measured_weight_g IS NOT NULL)`
      )
    ).toBe(0)
  })

  it('é idempotente: segunda execução não cria nada', async () => {
    const before = await count(`SELECT count(*) n FROM batch_item_specs`)
    const occBefore = await count(`SELECT count(*) n FROM quality_occurrences`)
    const again = await seedSpecs(ctx())
    expect(again.skipped).toMatch(/já existem/)
    expect(await count(`SELECT count(*) n FROM batch_item_specs`)).toBe(before)
    expect(await count(`SELECT count(*) n FROM quality_occurrences`)).toBe(
      occBefore
    )
  })
})
