import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { seedCampaign } from '@/shared/infra/database/seeds/campaign.seed'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

const d = pgEnabled ? describe : describe.skip

d('Seed da campanha de exemplo (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const NOW = new Date('2026-12-07T12:00:00Z')

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    const id = randomUUID()
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [id, `${id}@teste.local`]
    )
  })
  afterAll(async () => {
    await drop?.()
  })

  it('cria uma vez, agendada, e não repete na segunda rodada', async () => {
    expect((await seedCampaign(ds, NOW)).created).toBe(true)
    expect((await seedCampaign(ds, NOW)).created).toBe(false)
    const rows = await ds.query(
      `SELECT header_mode, starts_at FROM campaigns WHERE slug = 'natal-de-exemplo'`
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].header_mode).toBe('TEXT')
    expect(new Date(rows[0].starts_at).getTime()).toBeGreaterThan(
      Date.UTC(2028, 0, 1)
    )
  })

  it('não grava se a janela cruza outra campanha ativa', async () => {
    await ds.query(`DELETE FROM campaigns`)
    const admin = (await ds.query(`SELECT id FROM users LIMIT 1`))[0].id
    await ds.query(
      `INSERT INTO campaigns (id,name,slug,starts_at,ends_at,palette,header_mode,title,created_by)
       VALUES ($1,'Outra','outra','2028-11-01','2029-01-10','vinho','TEXT','x',$2)`,
      [randomUUID(), admin]
    )
    const out = await seedCampaign(ds, NOW)
    expect(out.created).toBe(false)
    expect(out.skipped).toMatch(/cruza/)
  })
})
