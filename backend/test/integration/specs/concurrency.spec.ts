import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import {
  addBatch,
  addModel,
  addProduct,
  addSupplier,
  buildSpecsUseCases,
  specsEntities
} from './specs-fixture'

const d = pgEnabled ? describe : describe.skip

d('Conferência concorrente do mesmo item (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb(specsEntities))
  })
  afterAll(async () => drop?.())

  it('várias chamadas simultâneas ao PUT do mesmo item resultam em uma única linha', async () => {
    const uc = buildSpecsUseCases(ds)
    const supplier = await addSupplier(ds)
    const batch = await addBatch(ds, supplier)
    const model = await addModel(ds)
    await addProduct(ds, batch, model)
    await uc.upsertSpec.execute(model, supplier, { agreedWeightG: 2 })
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) =>
        uc.upsertItem.execute(batch as never, model, {
          measuredAvgWeightG: 2 + i / 10,
          reportRef: `L${i}`
        })
      )
    )
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(0)
    const rows = await ds.query(
      `SELECT * FROM batch_item_specs WHERE batch_id=$1`,
      [batch]
    )
    expect(rows).toHaveLength(1)
    expect(Number(rows[0].agreed_weight_g)).toBe(2)
  })

  it('PUT do item e peso por peça ao mesmo tempo também geram uma linha só', async () => {
    const uc = buildSpecsUseCases(ds)
    const supplier = await addSupplier(ds)
    const batch = await addBatch(ds, supplier)
    const model = await addModel(ds)
    const p = await addProduct(ds, batch, model)
    await Promise.all([
      uc.upsertItem.execute(batch as never, model, { reportRef: 'a' }),
      uc.setWeight.execute(p, 1.5),
      uc.upsertItem.execute(batch as never, model, { reportRef: 'b' })
    ])
    const rows = await ds.query(
      `SELECT * FROM batch_item_specs WHERE batch_id=$1`,
      [batch]
    )
    expect(rows).toHaveLength(1)
  })
})
