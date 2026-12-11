import { DataSource } from 'typeorm'
import { AddCampaignLinks1789082700000 } from '@/shared/infra/database/migrations/1789082700000-AddCampaignLinks'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/** PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 add-campaign-links */
const d = pgEnabled ? describe : describe.skip

d('AddCampaignLinks (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  const has = async (table: string) =>
    (
      await ds.query(
        `SELECT 1 FROM information_schema.columns WHERE table_name=$1 AND column_name='campaign_id'`,
        [table]
      )
    ).length === 1
  const run = async (dir: 'up' | 'down') => {
    const qr = ds.createQueryRunner()
    await qr.startTransaction()
    await new AddCampaignLinks1789082700000()[dir](qr)
    await qr.commitTransaction()
    await qr.release()
  }
  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
  })
  afterAll(async () => {
    await drop?.()
  })

  it('up/down/up nas duas tabelas', async () => {
    expect(await has('promotions')).toBe(true)
    expect(await has('cart_rules')).toBe(true)
    await run('down')
    expect(await has('promotions')).toBe(false)
    expect(await has('cart_rules')).toBe(false)
    await run('up')
    expect(await has('promotions')).toBe(true)
    expect(await has('cart_rules')).toBe(true)
  })
})
