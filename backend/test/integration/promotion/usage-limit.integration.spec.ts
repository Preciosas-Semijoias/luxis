import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import {
  consumeUsage,
  releaseUsage,
  type UsageSpec
} from '@/shared/infra/persistence/typeorm/usage-limit'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * consumeUsage contra Postgres REAL. Ative com:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 usage-limit.integration
 */
const d = pgEnabled ? describe : describe.skip

const spec: UsageSpec = {
  table: 'promotion_targets',
  counter: 'units_consumed',
  limit: 'unit_limit'
}

d('consumeUsage / releaseUsage (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const userId = randomUUID()
  const categoryId = randomUUID()
  const modelId = randomUUID()
  const promotionId = randomUUID()

  const newTarget = async (limit: number | null, consumed = 0) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO promotion_targets (id, promotion_id, product_model_id, value, unit_limit, units_consumed)
       VALUES ($1,$2,$3,10,$4,$5)`,
      [id, promotionId, modelId, limit, consumed]
    )
    return id
  }
  const consumed = async (id: string) =>
    (
      await ds.query(
        `SELECT units_consumed FROM promotion_targets WHERE id = $1`,
        [id]
      )
    )[0].units_consumed as number

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Anéis','ACTIVE')`,
      [categoryId]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1,'Anel',$2,100,'foto','anel')`,
      [modelId, categoryId]
    )
    await ds.query(
      `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by)
       VALUES ($1,'Promo','FIXED_PRICE', now(), now() + interval '1 day', $2)`,
      [promotionId, userId]
    )
  })

  afterAll(async () => {
    await drop?.()
  })

  it('consome até o limite; a chamada que passaria devolve false e não altera', async () => {
    const id = await newTarget(3)
    expect(await consumeUsage(ds.manager, spec, id, 2)).toBe(true)
    expect(await consumeUsage(ds.manager, spec, id, 1)).toBe(true)
    expect(await consumeUsage(ds.manager, spec, id, 1)).toBe(false)
    expect(await consumed(id)).toBe(3)
  })

  it('quantidade que ultrapassa de uma vez não consome nada', async () => {
    const id = await newTarget(3, 1)
    expect(await consumeUsage(ds.manager, spec, id, 3)).toBe(false)
    expect(await consumed(id)).toBe(1)
  })

  it('sem limite sempre consome', async () => {
    const id = await newTarget(null)
    expect(await consumeUsage(ds.manager, spec, id, 1000)).toBe(true)
    expect(await consumed(id)).toBe(1000)
  })

  it('id inexistente devolve false', async () => {
    expect(await consumeUsage(ds.manager, spec, randomUUID(), 1)).toBe(false)
  })

  it('releaseUsage devolve unidades e nunca passa de zero', async () => {
    const id = await newTarget(5, 2)
    await releaseUsage(ds.manager, spec, id, 1)
    expect(await consumed(id)).toBe(1)
    await releaseUsage(ds.manager, spec, id, 4)
    expect(await consumed(id)).toBe(0)
  })

  it('duas chamadas concorrentes para a última unidade: exatamente uma vence', async () => {
    const id = await newTarget(5, 4)
    const results = await Promise.all([
      ds.transaction((m) => consumeUsage(m, spec, id, 1)),
      ds.transaction((m) => consumeUsage(m, spec, id, 1))
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await consumed(id)).toBe(5)
  })

  it('recusa tabela/coluna fora da lista', async () => {
    const id = await newTarget(3)
    await expect(
      consumeUsage(
        ds.manager,
        { ...spec, table: 'users; DROP TABLE users' } as never,
        id,
        1
      )
    ).rejects.toThrow()
    await expect(
      consumeUsage(ds.manager, { ...spec, counter: 'id' } as never, id, 1)
    ).rejects.toThrow()
  })

  it('quantidade inválida é recusada', async () => {
    const id = await newTarget(3)
    await expect(consumeUsage(ds.manager, spec, id, 0)).rejects.toThrow()
    await expect(consumeUsage(ds.manager, spec, id, 1.5)).rejects.toThrow()
  })
})
