import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { AddCampaignImageHeights1789082900000 } from '@/shared/infra/database/migrations/1789082900000-AddCampaignImageHeights'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

const d = pgEnabled ? describe : describe.skip

d('Migração AddCampaignImageHeights (Postgres real)', () => {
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

  const insert = (cols = '', vals: unknown[] = []) =>
    ds.query(
      `INSERT INTO campaigns (id,name,slug,starts_at,ends_at,palette,header_mode,title,created_by${cols})
       VALUES ($1,'a',$3,'2030-01-01','2030-01-02','vinho','TEXT','x',$2${vals.map((_, i) => `,$${i + 4}`).join('')})`,
      [randomUUID(), admin, randomUUID(), ...vals]
    )

  it('linhas existentes e novas ganham 420 (computador) e 360 (celular)', async () => {
    await insert()
    const [row] = await ds.query(
      `SELECT desktop_height, mobile_height FROM campaigns`
    )
    expect(row).toEqual({ desktop_height: 420, mobile_height: 360 })
  })

  it('o banco recusa altura fora de 120–900', async () => {
    await expect(insert(',desktop_height', [119])).rejects.toThrow(
      /CHK_campaigns_image_height/
    )
    await expect(insert(',mobile_height', [901])).rejects.toThrow(
      /CHK_campaigns_image_height/
    )
  })

  it('o down remove as colunas e o up as recoloca', async () => {
    const runner = ds.createQueryRunner()
    const mig = new AddCampaignImageHeights1789082900000()
    await mig.down(runner)
    const cols = () =>
      ds.query(
        `SELECT column_name FROM information_schema.columns WHERE table_name='campaigns' AND column_name LIKE '%_height'`
      )
    expect(await cols()).toHaveLength(0)
    await mig.up(runner)
    expect(await cols()).toHaveLength(2)
    await runner.release()
  })
})
