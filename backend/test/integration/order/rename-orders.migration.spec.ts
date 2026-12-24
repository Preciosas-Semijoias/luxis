import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { migrations } from '@/shared/infra/database/migrations'
import { CreateOrderItems1789081600000 } from '@/shared/infra/database/migrations/1789081600000-CreateOrderItems'
import { SaleOrderLink1789081700000 } from '@/shared/infra/database/migrations/1789081700000-SaleOrderLink'
import { AddOrderConfirmationFields1789081800000 } from '@/shared/infra/database/migrations/1789081800000-AddOrderConfirmationFields'
import { CreatePromotions1789081900000 } from '@/shared/infra/database/migrations/1789081900000-CreatePromotions'
import { CreateCartRules1789082000000 } from '@/shared/infra/database/migrations/1789082000000-CreateCartRules'
import { AddConfirmedDiscount1789082100000 } from '@/shared/infra/database/migrations/1789082100000-AddConfirmedDiscount'
import { AddCampaignLinks1789082700000 } from '@/shared/infra/database/migrations/1789082700000-AddCampaignLinks'
import { AddResellerCatalogLink1789083200000 } from '@/shared/infra/database/migrations/1789083200000-AddResellerCatalogLink'
import { HardenCartRules1789082200000 } from '@/shared/infra/database/migrations/1789082200000-HardenCartRules'
import { RenameLeadsToOrders1789081500000 } from '@/shared/infra/database/migrations/1789081500000-RenameLeadsToOrders'

/**
 * Migração que renomeia leads para orders (e SOLD para CONFIRMED), contra um
 * Postgres REAL. Ative com:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 rename-orders
 */
const enabled = process.env.PRECIOSAS_PG_TEMP_DB
const d = enabled ? describe : describe.skip

const conn = {
  type: 'postgres' as const,
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 5434),
  username: process.env.DB_USER ?? 'postgres',
  password: process.env.DB_PASSWORD ?? 'postgres'
}

d('RenameLeadsToOrders (Postgres real)', () => {
  const dbName = `preciosas_orders_${randomUUID().replace(/-/g, '').slice(0, 10)}`
  let admin: DataSource
  let ds: DataSource

  const ids = {
    customer: randomUUID(),
    reseller: randomUUID(),
    category: randomUUID(),
    model: randomUUID(),
    sold: randomUUID(),
    fresh: randomUUID()
  }

  const names = async (sql: string, params: unknown[] = []) =>
    (await ds.query(sql, params)).map((r: { n: string }) => r.n).sort()
  const tables = () =>
    names(
      `SELECT table_name AS n FROM information_schema.tables
        WHERE table_schema='public' AND table_name IN ('leads','orders')`
    )
  const indexes = () =>
    names(
      `SELECT indexname AS n FROM pg_indexes
        WHERE schemaname='public' AND tablename IN ('leads','orders')`
    )
  const constraints = () =>
    names(
      `SELECT conname AS n FROM pg_constraint
        WHERE conrelid IN (SELECT oid FROM pg_class
          WHERE relname IN ('leads','orders') AND relkind='r')`
    )
  const userCols = () =>
    names(
      `SELECT column_name AS n FROM information_schema.columns
        WHERE table_name='users' AND column_name IN
          ('leads_opt_in','last_lead_at','orders_opt_in','last_order_at')`
    )
  const run = async (dir: 'up' | 'down') => {
    const qr = ds.createQueryRunner()
    await qr.startTransaction()
    await new RenameLeadsToOrders1789081500000()[dir](qr)
    await qr.commitTransaction()
    await qr.release()
  }

  beforeAll(async () => {
    admin = await new DataSource({ ...conn, database: 'postgres' }).initialize()
    await admin.query(`CREATE DATABASE "${dbName}"`)
    ds = await new DataSource({
      ...conn,
      database: dbName,
      migrations: migrations.filter(
        (mig) =>
          mig !== RenameLeadsToOrders1789081500000 &&
          mig !== CreateOrderItems1789081600000 &&
          mig !== SaleOrderLink1789081700000 &&
          mig !== AddOrderConfirmationFields1789081800000 &&
          mig !== CreatePromotions1789081900000 &&
          mig !== CreateCartRules1789082000000 &&
          mig !== AddConfirmedDiscount1789082100000 &&
          mig !== HardenCartRules1789082200000 &&
          // depende das tabelas de promoções e regras, que este teste não cria
          mig !== AddCampaignLinks1789082700000 &&
          // altera a tabela orders
          mig !== AddResellerCatalogLink1789083200000
      ),
      migrationsRun: false
    }).initialize()
    await ds.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`)
    await ds.runMigrations()

    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Cliente','11987654321')`,
      [ids.customer]
    )
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, leads_opt_in)
       VALUES ($1, 'Rev', 'X', '11912345678', $2, 'x', 'RESELLER', 'Rua', 'ACTIVE', true)`,
      [ids.reseller, `${ids.reseller}@teste.local`]
    )
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Anéis','ACTIVE')`,
      [ids.category]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1,'Anel',$2,10,'foto','anel')`,
      [ids.model, ids.category]
    )
    for (const [id, code, status] of [
      [ids.sold, 'AAAAAA', 'SOLD'],
      [ids.fresh, 'BBBBBB', 'NEW']
    ]) {
      await ds.query(
        `INSERT INTO leads (id, code, customer_id, product_model_id, reseller_id, assigned_by, status)
         VALUES ($1,$2,$3,$4,$5,'NEAREST',$6)`,
        [id, code, ids.customer, ids.model, ids.reseller, status]
      )
    }
    await run('up')
  })

  afterAll(async () => {
    await ds?.destroy()
    await admin?.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)
    await admin?.destroy()
  })

  it('orders existe e leads não', async () => {
    expect(await tables()).toEqual(['orders'])
  })

  it('SOLD vira CONFIRMED e NEW fica NEW', async () => {
    const rows = await ds.query(`SELECT id, status FROM orders`)
    const by = Object.fromEntries(
      rows.map((r: { id: string; status: string }) => [r.id, r.status])
    )
    expect(by[ids.sold]).toBe('CONFIRMED')
    expect(by[ids.fresh]).toBe('NEW')
  })

  it('índices, constraints e FKs renomeados', async () => {
    const idx = await indexes()
    for (const n of [
      'UQ_orders_code',
      'IDX_orders_reseller_status',
      'IDX_orders_customer_id',
      'IDX_orders_created_at',
      'IDX_orders_customer_model_created'
    ])
      expect(idx).toContain(n)
    expect(idx.some((n: string) => n.includes('leads'))).toBe(false)
    const cons = await constraints()
    for (const n of [
      'PK_orders',
      'CHK_orders_status',
      'CHK_orders_assigned_by',
      'FK_orders_customer',
      'FK_orders_product_model',
      'FK_orders_reseller'
    ])
      expect(cons).toContain(n)
    expect(cons.some((n: string) => n.includes('leads'))).toBe(false)
  })

  it('CHK_orders_status aceita CONFIRMED e rejeita SOLD', async () => {
    const [{ def }] = await ds.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname='CHK_orders_status'`
    )
    for (const s of ['NEW', 'CONTACTED', 'CONFIRMED', 'LOST', 'EXPIRED'])
      expect(def).toContain(`'${s}'`)
    expect(def).not.toContain('SOLD')
    await expect(
      ds.query(`UPDATE orders SET status='SOLD' WHERE id=$1`, [ids.fresh])
    ).rejects.toThrow()
  })

  it('colunas de users renomeadas', async () => {
    expect(await userCols()).toEqual(['last_order_at', 'orders_opt_in'])
    const [u] = await ds.query(`SELECT orders_opt_in FROM users WHERE id=$1`, [
      ids.reseller
    ])
    expect(u.orders_opt_in).toBe(true)
  })

  it('down desfaz tudo (CONFIRMED volta a SOLD)', async () => {
    await run('down')
    expect(await tables()).toEqual(['leads'])
    const idx = await indexes()
    expect(idx).toContain('UQ_leads_code')
    expect(idx).toContain('IDX_leads_customer_model_created')
    const cons = await constraints()
    expect(cons).toContain('CHK_leads_status')
    expect(cons).toContain('FK_leads_reseller')
    expect(cons).toContain('PK_leads')
    expect(cons.some((n: string) => n.includes('orders'))).toBe(false)
    const rows = await ds.query(`SELECT id, status FROM leads`)
    const by = Object.fromEntries(
      rows.map((r: { id: string; status: string }) => [r.id, r.status])
    )
    expect(by[ids.sold]).toBe('SOLD')
    expect(by[ids.fresh]).toBe('NEW')
    expect(await userCols()).toEqual(['last_lead_at', 'leads_opt_in'])
  })
})
