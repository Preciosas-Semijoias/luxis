import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { ensureAppRole } from '@/shared/infra/database/maintenance/ensure-app-role'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/** O usuário da aplicação em produção, contra Postgres REAL (PRECIOSAS_PG_TEMP_DB=1). */
const d = pgEnabled ? describe : describe.skip

d('usuário de banco da aplicação (Postgres real)', () => {
  let owner: DataSource
  let app: DataSource
  let drop: () => Promise<void>
  const user = `preciosas_app_${randomUUID().slice(0, 8)}`
  const password = 'SenhaDeTeste0123456789abcdef'
  const connect = (secret: string) =>
    new DataSource({
      ...(owner.options as object),
      username: user,
      password: secret
    } as never).initialize()

  beforeAll(async () => {
    ;({ ds: owner, drop } = await createMigratedTempDb([]))
    await ensureAppRole(owner, user, password)
    app = await connect(password)
  })
  afterAll(async () => {
    await app?.destroy()
    await owner?.query(`DROP OWNED BY "${user}"`)
    await owner?.query(`DROP ROLE "${user}"`)
    await drop?.()
  })

  it('lê e grava negócio, e a mudança entra no histórico', async () => {
    const id = randomUUID()
    await app.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Anéis','ACTIVE')`,
      [id]
    )
    await app.query(`UPDATE categories SET name = 'Brincos' WHERE id = $1`, [
      id
    ])
    await app.query(`DELETE FROM categories WHERE id = $1`, [id])
    const [{ n }] = await app.query(
      `SELECT count(*)::int AS n FROM audit_log WHERE entity = 'categories'`
    )
    expect(n).toBe(3)
  })

  it.each([
    `UPDATE audit_log SET actor_name = 'x'`,
    `DELETE FROM audit_log`,
    `TRUNCATE audit_log`,
    `ALTER TABLE categories DISABLE TRIGGER preciosas_audit`,
    `DROP TABLE audit_log`,
    `CREATE TABLE intrusa (id int)`,
    `DELETE FROM migrations`
  ])('não consegue: %s', async (sql) => {
    await expect(app.query(sql)).rejects.toThrow(
      /permission denied|must be owner/
    )
  })

  it('ainda roda a limpeza do que venceu', async () => {
    await expect(
      app.query('SELECT preciosas_purge_audit_log() AS n')
    ).resolves.toHaveLength(1)
  })

  it('tabela criada depois já nasce acessível', async () => {
    await owner.query('CREATE TABLE futura (id int)')
    await expect(app.query('SELECT * FROM futura')).resolves.toEqual([])
  })

  it('rodar de novo troca a senha sem erro', async () => {
    await ensureAppRole(owner, user, 'OutraSenha0123456789abcdefgh')
    const again = await connect('OutraSenha0123456789abcdefgh')
    await again.destroy()
    await expect(connect(password)).rejects.toThrow(/password/)
  })
})
