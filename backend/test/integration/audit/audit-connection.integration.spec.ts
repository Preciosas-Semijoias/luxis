import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { applyAuditContext } from '@/shared/infra/audit/audit-connection'
import { auditContext } from '@/shared/infra/audit/audit-context'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/** Autor por conexão contra Postgres REAL (PRECIOSAS_PG_TEMP_DB=1). */
const d = pgEnabled ? describe : describe.skip

d('histórico: autor em cada conexão (Postgres real)', () => {
  let base: DataSource
  let ds: DataSource
  let drop: () => Promise<void>

  const actor = (actorId: string, name = 'Ana Lima') => ({
    actorType: 'USER' as const,
    actorId,
    actorName: name,
    actorRole: 'ADMIN',
    ip: '203.0.113.9',
    requestId: randomUUID(),
    action: 'POST /categories'
  })
  const insert = (name: string, source: Pick<DataSource, 'query'> = ds) =>
    source.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,$2,'ACTIVE')`,
      [randomUUID(), name]
    )
  const logOf = async (name: string) =>
    (
      await ds.query(`SELECT * FROM audit_log WHERE after ->> 'name' = $1`, [
        name
      ])
    )[0]

  beforeAll(async () => {
    ;({ ds: base, drop } = await createMigratedTempDb([]))
    // pool de uma conexão: toda reutilização e disputa acontece de verdade
    ds = applyAuditContext(
      new DataSource({ ...base.options, extra: { max: 1 } } as never)
    )
    await ds.initialize()
  })
  afterAll(async () => {
    await ds?.destroy()
    await drop?.()
  })

  it('save do TypeORM dentro do contexto grava o autor', async () => {
    const id = randomUUID()
    const who = actor(randomUUID())
    await auditContext.run(who, () =>
      ds.getRepository(CategoryTypeOrmEntity).save({
        id: id as never,
        name: 'Pelo save',
        status: 'ACTIVE' as never
      })
    )
    expect(await logOf('Pelo save')).toMatchObject({
      actor_type: 'USER',
      actor_id: who.actorId,
      actor_name: 'Ana Lima',
      actor_role: 'ADMIN',
      ip: '203.0.113.9',
      request_id: who.requestId,
      action: 'POST /categories'
    })
  })

  it('SQL escrito à mão também', async () => {
    const who = actor(randomUUID())
    await auditContext.run(who, () => insert('Na mão'))
    expect((await logOf('Na mão')).actor_id).toBe(who.actorId)
  })

  it('conexão reaproveitada sem contexto vira SYSTEM, sem sobra do anterior', async () => {
    await auditContext.run(actor(randomUUID()), () => insert('Antes'))
    await insert('Depois')
    expect(await logOf('Depois')).toMatchObject({
      actor_type: 'SYSTEM',
      actor_id: null,
      actor_name: null,
      ip: null,
      request_id: null,
      action: null
    })
  })

  it('com o pool cheio, cada transação leva o próprio autor', async () => {
    const people = Array.from({ length: 10 }, (_, i) => ({
      name: `Concorrente ${i}`,
      who: actor(randomUUID())
    }))
    await Promise.all(
      people.map(({ name, who }) =>
        auditContext.run(who, () =>
          ds.transaction(async (manager) => {
            await manager.query('SELECT pg_sleep(0.01)')
            await insert(name, manager)
          })
        )
      )
    )
    for (const { name, who } of people) {
      expect((await logOf(name)).actor_id).toBe(who.actorId)
    }
  })
})
