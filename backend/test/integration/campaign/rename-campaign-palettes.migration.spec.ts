import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { RenameCampaignPalettes1789082800000 } from '@/shared/infra/database/migrations/1789082800000-RenameCampaignPalettes'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

const d = pgEnabled ? describe : describe.skip

d('Migração RenameCampaignPalettes (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const admin = randomUUID()

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [admin, `${admin}@teste.local`]
    )
  })
  afterAll(async () => {
    await drop?.()
  })

  const insert = (slug: string, palette: string, day: number) =>
    ds.query(
      `INSERT INTO campaigns (id,name,slug,starts_at,ends_at,palette,header_mode,title,created_by)
       VALUES ($1,$2,$2,$3,$4,$5,'TEXT','x',$6)`,
      [
        randomUUID(),
        slug,
        new Date(Date.UTC(2030, 0, day)),
        new Date(Date.UTC(2030, 0, day + 1)),
        palette,
        admin
      ]
    )
  const palette = async (slug: string) =>
    (await ds.query(`SELECT palette FROM campaigns WHERE slug = $1`, [slug]))[0]
      .palette

  it('troca as chaves antigas pelas de cor e desfaz no down; as demais ficam', async () => {
    await insert('a', 'natal', 1)
    await insert('b', 'dia-das-maes', 3)
    await insert('c', 'black-friday', 5)
    await insert('d', 'padrao', 7)
    await insert('e', 'safira', 9)
    const runner = ds.createQueryRunner()
    const mig = new RenameCampaignPalettes1789082800000()
    await mig.up(runner)
    expect(await palette('a')).toBe('vinho')
    expect(await palette('b')).toBe('rosa')
    expect(await palette('c')).toBe('grafite')
    expect(await palette('d')).toBe('padrao')
    expect(await palette('e')).toBe('safira')
    await mig.down(runner)
    expect(await palette('a')).toBe('natal')
    expect(await palette('c')).toBe('black-friday')
    expect(await palette('e')).toBe('safira')
    await runner.release()
  })
})
