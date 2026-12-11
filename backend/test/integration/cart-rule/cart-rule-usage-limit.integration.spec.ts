import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import {
  consumeUsage,
  releaseUsage,
  type UsageSpec
} from '@/shared/infra/persistence/typeorm/usage-limit'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * consumeUsage sobre cart_rules contra Postgres REAL. Ative com:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 cart-rule-usage-limit
 */
const d = pgEnabled ? describe : describe.skip

const spec: UsageSpec = {
  table: 'cart_rules',
  counter: 'uses_consumed',
  limit: 'max_uses'
}

d('consumeUsage sobre cart_rules (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const userId = randomUUID()

  const newRule = async (maxUses: number | null, consumed = 0) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO cart_rules (id, name, kind, starts_at, ends_at, max_uses, uses_consumed, params, created_by)
       VALUES ($1,'R','ORDER_DISCOUNT', now(), now() + interval '1 day', $2, $3, '{}'::jsonb, $4)`,
      [id, maxUses, consumed, userId]
    )
    return id
  }
  const consumed = async (id: string) =>
    (
      await ds.query(`SELECT uses_consumed FROM cart_rules WHERE id = $1`, [id])
    )[0].uses_consumed as number

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
  })

  afterAll(async () => {
    await drop?.()
  })

  it('consome até o limite; a chamada que passaria devolve false', async () => {
    const id = await newRule(2)
    expect(await consumeUsage(ds.manager, spec, id, 1)).toBe(true)
    expect(await consumeUsage(ds.manager, spec, id, 1)).toBe(true)
    expect(await consumeUsage(ds.manager, spec, id, 1)).toBe(false)
    expect(await consumed(id)).toBe(2)
  })

  it('sem limite sempre consome; release nunca passa de zero', async () => {
    const id = await newRule(null)
    expect(await consumeUsage(ds.manager, spec, id, 50)).toBe(true)
    await releaseUsage(ds.manager, spec, id, 80)
    expect(await consumed(id)).toBe(0)
  })

  it('concorrência pela última unidade: exatamente uma vence', async () => {
    const id = await newRule(5, 4)
    const results = await Promise.all([
      ds.transaction((m) => consumeUsage(m, spec, id, 1)),
      ds.transaction((m) => consumeUsage(m, spec, id, 1))
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await consumed(id)).toBe(5)
  })

  it('combinação cruzada tabela/coluna é recusada', async () => {
    const id = await newRule(3)
    await expect(
      consumeUsage(
        ds.manager,
        {
          table: 'cart_rules',
          counter: 'units_consumed',
          limit: 'max_uses'
        } as never,
        id,
        1
      )
    ).rejects.toThrow()
  })
})
