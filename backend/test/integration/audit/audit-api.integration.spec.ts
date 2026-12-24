import { randomUUID } from 'crypto'
import { AbilityBuilder, Ability } from '@casl/ability'
import { DataSource } from 'typeorm'
import { ListAuditLogUseCase } from '@/modules/audit/application/use-cases/list-audit-log.use-case'
import { AuditRetentionService } from '@/modules/audit/application/services/audit-retention.service'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { applyAuditContext } from '@/shared/infra/audit/audit-connection'
import { auditContext } from '@/shared/infra/audit/audit-context'
import { AuditCaslRule } from '@/shared/infra/auth/casl/rules/audit.rules'
import { ReadAuditLogPolicy } from '@/shared/infra/auth/policies/audit/read-audit-log.policy'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

describe('histórico: quem pode ler', () => {
  it.each([
    [Role.ADMIN, true],
    [Role.ASSISTANT, false],
    [Role.RESELLER, false]
  ])('%s → %s', (role, allowed) => {
    const builder = new AbilityBuilder(Ability as never)
    new AuditCaslRule().buildFor({ id: 'u', role } as never, builder as never)
    expect(new ReadAuditLogPolicy().handle(builder.build() as never)).toBe(
      allowed
    )
  })
})

/** Consulta contra Postgres REAL (PRECIOSAS_PG_TEMP_DB=1). */
const d = pgEnabled ? describe : describe.skip

d('histórico: consulta (Postgres real)', () => {
  let base: DataSource
  let ds: DataSource
  let drop: () => Promise<void>
  let list: ListAuditLogUseCase

  const admin = randomUUID()
  const as = <T>(action: string, fn: () => Promise<T>, actorId = admin) =>
    auditContext.run(
      {
        actorType: 'USER',
        actorId,
        actorName: 'Ana Lima',
        actorRole: 'ADMIN',
        ip: '203.0.113.9',
        requestId: randomUUID(),
        action
      },
      fn
    )
  const categories = (n: number) =>
    ds.query(
      `INSERT INTO categories (id, name, status)
       SELECT uuid_generate_v4(), 'c' || uuid_generate_v4(), 'ACTIVE'
         FROM generate_series(1, $1)`,
      [n]
    )
  const search = (query: Record<string, unknown> = {}) =>
    list.execute({ page: 1, limit: 25, ...query } as never)

  beforeAll(async () => {
    ;({ ds: base, drop } = await createMigratedTempDb([]))
    ds = await applyAuditContext(new DataSource(base.options)).initialize()
    list = new ListAuditLogUseCase(ds)
  })
  afterAll(async () => {
    await ds?.destroy()
    await drop?.()
  })

  it('uma requisição com várias linhas é um item, o mais novo primeiro', async () => {
    await as('POST /primeira', () => categories(3))
    await as('POST /segunda', () => categories(1))

    const { items, total } = await search()

    expect(total).toBe(2)
    expect(items.map((i) => [i.action, i.changeCount])).toEqual([
      ['POST /segunda', 1],
      ['POST /primeira', 3]
    ])
    expect(items[0]).toMatchObject({
      kind: 'CHANGE',
      actorType: 'USER',
      actorId: admin,
      actorName: 'Ana Lima',
      ip: '203.0.113.9'
    })
    expect(items[0].changes[0]).toMatchObject({
      entity: 'categories',
      op: 'INSERT'
    })
  })

  it('ação enorme vem com 50 mudanças e a contagem total', async () => {
    await as('DELETE /batches/:id', () => categories(300))
    const [item] = (await search({ limit: 1 })).items
    expect(item.changeCount).toBe(300)
    expect(item.changes).toHaveLength(50)
  })

  it('o evento de acesso dá nome à ação e traz a contagem de repetições', async () => {
    await ds.query(
      `INSERT INTO audit_log (kind, action, actor_type, ip, "after")
       VALUES ('ACCESS','auth.login_failed','ANONYMOUS','198.51.100.1','{"route":"POST /auth/login","count":40}')`
    )
    const [item] = (await search({ kind: 'ACCESS' })).items
    expect(item).toMatchObject({
      action: 'auth.login_failed',
      route: 'POST /auth/login',
      count: 40,
      changes: []
    })
  })

  it('o nome da cliente é resolvido na leitura', async () => {
    const sub = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone, cognito_sub) VALUES ($1,'Carla','11912345678',$2)`,
      [randomUUID(), sub]
    )
    await ds.query(
      `INSERT INTO audit_log (kind, action, actor_type, actor_id)
       VALUES ('ACCESS','customer.login','CUSTOMER',$1)`,
      [sub]
    )
    const [item] = (await search({ actorId: [sub] })).items
    expect(item.actorName).toBe('Carla')
  })

  it('filtra por período, pessoa, tabela e tipo', async () => {
    const other = randomUUID()
    await as('POST /outra', () => categories(1), other)

    expect((await search({ actorId: [other] })).total).toBe(1)
    expect((await search({ entity: ['customers'] })).items.length).toBe(1)
    expect((await search({ kind: 'ACCESS' })).total).toBe(2)
    expect((await search({ actorId: [admin, other] })).total).toBeGreaterThan(2)
    expect(
      (await search({ entity: ['customers', 'categories'] })).total
    ).toBeGreaterThan(1)
    const future = new Date(Date.now() + 3_600_000).toISOString()
    expect((await search({ from: future })).total).toBe(0)
    expect((await search({ to: future })).total).toBeGreaterThan(0)
  })

  it('a limpeza apaga o que venceu', async () => {
    await ds.query(
      `INSERT INTO audit_log (kind, actor_type, action, occurred_at)
       VALUES ('ACCESS','SYSTEM','velho', now() - interval '13 months')`
    )
    await expect(new AuditRetentionService(ds).runOnce()).resolves.toEqual({
      deleted: 1
    })
  })
})
