import { DataSource } from 'typeorm'
import { AddCampaignLinks1789082700000 } from '@/shared/infra/database/migrations/1789082700000-AddCampaignLinks'
import { CreateCampaigns1789082600000 } from '@/shared/infra/database/migrations/1789082600000-CreateCampaigns'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/** PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 create-campaigns */
const d = pgEnabled ? describe : describe.skip

d('CreateCampaigns (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const exists = async () =>
    (
      await ds.query(
        `SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='campaigns'`
      )
    ).length === 1
  // AddCampaignLinks depende da tabela: sai antes e volta depois.
  const run = async (dir: 'up' | 'down') => {
    const qr = ds.createQueryRunner()
    await qr.startTransaction()
    if (dir === 'down') await new AddCampaignLinks1789082700000().down(qr)
    await new CreateCampaigns1789082600000()[dir](qr)
    if (dir === 'up') await new AddCampaignLinks1789082700000().up(qr)
    await qr.commitTransaction()
    await qr.release()
  }

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
  })
  afterAll(async () => {
    await drop?.()
  })

  it('up/down/up', async () => {
    expect(await exists()).toBe(true)
    await run('down')
    expect(await exists()).toBe(false)
    await run('up')
    expect(await exists()).toBe(true)
  })

  it('slug é único', async () => {
    const u = '11111111-1111-1111-1111-111111111111'
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1,'A','B','11912345678','m@t.local','x','ADMIN','R','ACTIVE',false)`,
      [u]
    )
    const ins = () =>
      ds.query(
        `INSERT INTO campaigns (id,name,slug,starts_at,ends_at,palette,header_mode,created_by)
         VALUES (uuid_generate_v4(),'n','mesmo',now(),now()+interval '1 day','padrao','TEXT',$1)`,
        [u]
      )
    await ins()
    await expect(ins()).rejects.toThrow()
  })
})
