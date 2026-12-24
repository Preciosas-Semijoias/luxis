import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { UNAUDITED_TABLES } from '@/shared/infra/audit/audit-tables'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/** Gatilhos do histórico contra Postgres REAL (PRECIOSAS_PG_TEMP_DB=1). */
const d = pgEnabled ? describe : describe.skip

d('histórico: gatilhos (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>

  const rows = (entity: string) =>
    ds.query(
      `SELECT * FROM audit_log WHERE entity = $1 ORDER BY occurred_at, id`,
      [entity]
    )
  const category = async (name = 'Anéis') => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,$2,'ACTIVE')`,
      [id, `${name} ${id}`]
    )
    return id
  }
  const user = async () => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in, catalog_code)
       VALUES ($1,'Ana','Lima','11912345678',$2,'segredo-hash','RESELLER','Rua','ACTIVE',false,$3)`,
      [id, `${id}@teste.local`, id.slice(0, 12)]
    )
    return id
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
  })
  afterAll(async () => {
    await drop?.()
  })

  it('INSERT, UPDATE e DELETE gravam antes e depois', async () => {
    const id = await category()
    await ds.query(`UPDATE categories SET status = 'INACTIVE' WHERE id = $1`, [
      id
    ])
    await ds.query(`DELETE FROM categories WHERE id = $1`, [id])
    const log = (await rows('categories')).filter((r) => r.entity_id === id)

    expect(log).toHaveLength(3)
    expect(log[0]).toMatchObject({
      kind: 'CHANGE',
      actor_type: 'SYSTEM',
      before: null
    })
    expect(log[1].before).toEqual({ status: 'ACTIVE' })
    expect(log[1].after).toEqual({ status: 'INACTIVE' })
    expect(log[2].before).toMatchObject({ id, status: 'INACTIVE' })
    expect(log[2].after).toBeNull()
  })

  it('UPDATE sem mudança não grava, inclusive só de updated_at', async () => {
    const id = await user()
    const before = (await rows('users')).length
    await ds.query(`UPDATE users SET name = name WHERE id = $1`, [id])
    await ds.query(`UPDATE users SET last_order_at = now() WHERE id = $1`, [id])
    expect(await rows('users')).toHaveLength(before)
  })

  it('segredo nunca aparece', async () => {
    const id = await user()
    await ds.query(
      `UPDATE users SET password_hash = 'outro', token_version = 5 WHERE id = $1`,
      [id]
    )
    await ds.query(
      `INSERT INTO password_reset_requests (id, user_id, username, email, phone, token, status)
       VALUES ($1,$2,'Ana','a@b.c','11912345678','token-secreto','PENDING')`,
      [randomUUID(), id]
    )
    const all = await ds.query(
      `SELECT coalesce(before::text,'') || coalesce(after::text,'') AS t FROM audit_log`
    )
    expect(all.map((r: { t: string }) => r.t).join()).not.toMatch(
      /password_hash|segredo-hash|token|catalog_code/
    )
  })

  it('dado de cliente é mascarado e o cofre fica de fora', async () => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone, cep, cpf_mask, cognito_sub)
       VALUES ($1,'Carla','11912345678','01001000','***.123','sub-1')`,
      [id]
    )
    await ds.query(`UPDATE customers SET phone = '11999999999' WHERE id = $1`, [
      id
    ])
    const [created, changed] = await rows('customers')
    expect(created.after).toMatchObject({
      name: '***',
      phone: '***',
      cep: '***',
      email: null
    })
    expect(created.after).not.toHaveProperty('cpf_mask')
    expect(created.after).not.toHaveProperty('cognito_sub')
    expect(changed.before).toEqual({ phone: '***' })
    expect(changed.after).toEqual({ phone: '***' })
  })

  it('o endereço e a localização da equipe são mascarados', async () => {
    const id = await user()
    await ds.query(
      `UPDATE users SET residence = 'Rua Nova', lat = -23.5, lng = -46.6 WHERE id = $1`,
      [id]
    )
    const all = await rows('users')
    const mine = all.filter((r: { entity_id: string }) => r.entity_id === id)
    expect(mine[0].after).toMatchObject({ residence: '***', name: 'Ana' })
    expect(mine[1].after).toEqual({ residence: '***', lat: '***', lng: '***' })
  })

  it('tabela com chave composta identifica a linha', async () => {
    const owner = await user()
    const [{ id: portfolio }] = await ds.query(
      `INSERT INTO customer_portfolios (id, "resellerId") VALUES ($1,$2) RETURNING id`,
      [randomUUID(), owner]
    )
    const customer = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'C','11912345678')`,
      [customer]
    )
    await ds.query(
      `INSERT INTO customer_portfolio_customers (portfolio_id, customer_id) VALUES ($1,$2)`,
      [portfolio, customer]
    )
    const [row] = await rows('customer_portfolio_customers')
    expect(row.entity_id).toContain(customer)
  })

  it('toda tabela é auditada ou está na lista', async () => {
    const missing = await ds.query(
      `SELECT c.relname FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
          AND NOT EXISTS (SELECT 1 FROM pg_trigger t
                           WHERE t.tgrelid = c.oid AND t.tgname = 'preciosas_audit')
          AND NOT (c.relname = ANY($1))`,
      [UNAUDITED_TABLES]
    )
    expect(missing).toEqual([])
  })

  it('toda coluna com cara de segredo está fora do registro', async () => {
    const columns = await ds.query(
      `SELECT DISTINCT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name <> ALL($1)
          AND column_name ~ 'password|token|cpf|secret|catalog_code|cognito_sub'`,
      [UNAUDITED_TABLES]
    )
    const [{ src }] = await ds.query(
      `SELECT prosrc AS src FROM pg_proc WHERE proname = 'preciosas_audit_table'`
    )
    for (const { column_name } of columns)
      expect(src).toContain(`${column_name}`)
  })

  it('o histórico é só inclusão; a limpeza apaga só o que passou de 12 meses', async () => {
    await category()
    await expect(ds.query(`UPDATE audit_log SET action = 'x'`)).rejects.toThrow(
      'só inclusão'
    )
    await expect(ds.query(`DELETE FROM audit_log`)).rejects.toThrow(
      'só inclusão'
    )
    await expect(ds.query(`TRUNCATE audit_log`)).rejects.toThrow('só inclusão')

    await ds.query(
      `INSERT INTO audit_log (kind, actor_type, action, occurred_at)
       VALUES ('ACCESS','SYSTEM','velho', now() - interval '13 months'),
              ('ACCESS','SYSTEM','recente', now() - interval '11 months')`
    )
    const [{ n }] = await ds.query(`SELECT preciosas_purge_audit_log() AS n`)
    expect(n).toBe(1)
    const left = await ds.query(
      `SELECT action FROM audit_log WHERE action IN ('velho','recente')`
    )
    expect(left).toEqual([{ action: 'recente' }])
  })
})
