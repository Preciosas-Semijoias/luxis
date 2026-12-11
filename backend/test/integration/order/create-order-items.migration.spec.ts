import { createHash, randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { migrations } from '@/shared/infra/database/migrations'
import { CreateOrderItems1789081600000 } from '@/shared/infra/database/migrations/1789081600000-CreateOrderItems'
import { SaleOrderLink1789081700000 } from '@/shared/infra/database/migrations/1789081700000-SaleOrderLink'
import { AddOrderConfirmationFields1789081800000 } from '@/shared/infra/database/migrations/1789081800000-AddOrderConfirmationFields'
import { CreatePromotions1789081900000 } from '@/shared/infra/database/migrations/1789081900000-CreatePromotions'
import { CreateCartRules1789082000000 } from '@/shared/infra/database/migrations/1789082000000-CreateCartRules'
import { AddConfirmedDiscount1789082100000 } from '@/shared/infra/database/migrations/1789082100000-AddConfirmedDiscount'
import { AddCampaignLinks1789082700000 } from '@/shared/infra/database/migrations/1789082700000-AddCampaignLinks'
import { HardenCartRules1789082200000 } from '@/shared/infra/database/migrations/1789082200000-HardenCartRules'

/**
 * Migração dos itens do pedido contra um Postgres REAL: pedidos antigos (um
 * modelo) ganham um item, `items_key` e `migrated`. Ative com:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 create-order-items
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

d('CreateOrderItems (Postgres real)', () => {
  const dbName = `preciosas_items_${randomUUID().replace(/-/g, '').slice(0, 10)}`
  let admin: DataSource
  let ds: DataSource

  const ids = {
    customer: randomUUID(),
    reseller: randomUUID(),
    category: randomUUID(),
    model: randomUUID(),
    first: randomUUID(),
    second: randomUUID()
  }
  const run = async (dir: 'up' | 'down') => {
    const qr = ds.createQueryRunner()
    await qr.startTransaction()
    await new CreateOrderItems1789081600000()[dir](qr)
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
          mig !== CreateOrderItems1789081600000 &&
          mig !== SaleOrderLink1789081700000 &&
          mig !== AddOrderConfirmationFields1789081800000 &&
          mig !== CreatePromotions1789081900000 &&
          mig !== CreateCartRules1789082000000 &&
          mig !== AddConfirmedDiscount1789082100000 &&
          mig !== HardenCartRules1789082200000 &&
          // depende das tabelas de promoções e regras, que este teste não cria
          mig !== AddCampaignLinks1789082700000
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
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Rev', 'X', '11912345678', $2, 'x', 'RESELLER', 'Rua', 'ACTIVE', true)`,
      [ids.reseller, `${ids.reseller}@teste.local`]
    )
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Anéis','ACTIVE')`,
      [ids.category]
    )
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1,'Anel',$2,123.45,'foto','anel')`,
      [ids.model, ids.category]
    )
    for (const [id, code] of [
      [ids.first, 'AAAAAA'],
      [ids.second, 'BBBBBB']
    ]) {
      await ds.query(
        `INSERT INTO orders (id, code, customer_id, product_model_id, reseller_id, assigned_by, status)
         VALUES ($1,$2,$3,$4,$5,'NEAREST','NEW')`,
        [id, code, ids.customer, ids.model, ids.reseller]
      )
    }
    await run('up')
  })

  afterAll(async () => {
    await ds?.destroy()
    await admin?.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)
    await admin?.destroy()
  })

  it('migração de leads existentes gera um item por pedido, preço do modelo, migrated=true e items_key correspondente', async () => {
    const items = await ds.query(
      `SELECT order_id, product_model_id, quantity, unit_price, availability, retired_quantity
         FROM order_items ORDER BY order_id`
    )
    expect(items).toHaveLength(2)
    for (const it of items) {
      expect(it).toMatchObject({
        product_model_id: ids.model,
        quantity: 1,
        unit_price: '123.45',
        availability: 'UNKNOWN',
        retired_quantity: 0
      })
    }
    const orders = await ds.query(`SELECT items_key, migrated FROM orders`)
    const key = createHash('md5').update(`${ids.model}:1`).digest('hex')
    expect(orders).toHaveLength(2)
    for (const o of orders) {
      expect(o.items_key).toBe(key)
      expect(o.migrated).toBe(true)
    }
  })

  it('product_model_id sai de orders e os índices novos existem', async () => {
    const cols = await ds.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name='orders' AND column_name='product_model_id'`
    )
    expect(cols).toHaveLength(0)
    const idx = (
      await ds.query(
        `SELECT indexname FROM pg_indexes WHERE schemaname='public'`
      )
    ).map((r: { indexname: string }) => r.indexname)
    expect(idx).toContain('IDX_orders_customer_items_created')
    expect(idx).not.toContain('IDX_orders_customer_model_created')
  })

  it('CHECKs dos itens recusam quantidade 0, disponibilidade inválida e retirada acima da quantidade', async () => {
    const insert = (q: number, availability: string, retired: number) =>
      ds.query(
        `INSERT INTO order_items (id, order_id, product_model_id, quantity, unit_price, availability, retired_quantity)
         VALUES (uuid_generate_v4(), $1, $2, $3, 1, $4, $5)`,
        [ids.first, ids.model, q, availability, retired]
      )
    await expect(insert(0, 'UNKNOWN', 0)).rejects.toThrow()
    await expect(insert(1, 'XYZ', 0)).rejects.toThrow()
    await expect(insert(1, 'HAVE', 2)).rejects.toThrow()
    await expect(insert(2, 'HAVE', 2)).resolves.toBeDefined()
  })

  it('down restaura product_model_id e up de novo funciona', async () => {
    await ds.query(`DELETE FROM order_items WHERE quantity = 2`)
    await run('down')
    const rows = await ds.query(`SELECT product_model_id FROM orders`)
    expect(
      rows.every(
        (r: { product_model_id: string }) => r.product_model_id === ids.model
      )
    ).toBe(true)
    await run('up')
    const n = await ds.query(`SELECT COUNT(*)::int AS n FROM order_items`)
    expect(n[0].n).toBe(2)
  })
})
