import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { migrations } from '@/shared/infra/database/migrations'
import { CreatePromotions1789081900000 } from '@/shared/infra/database/migrations/1789081900000-CreatePromotions'
import { CreateCartRules1789082000000 } from '@/shared/infra/database/migrations/1789082000000-CreateCartRules'
import { AddConfirmedDiscount1789082100000 } from '@/shared/infra/database/migrations/1789082100000-AddConfirmedDiscount'
import { AddCampaignLinks1789082700000 } from '@/shared/infra/database/migrations/1789082700000-AddCampaignLinks'
import { HardenCartRules1789082200000 } from '@/shared/infra/database/migrations/1789082200000-HardenCartRules'

/**
 * Migração de promoções contra um Postgres REAL. Ative com:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 create-promotions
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

d('CreatePromotions (Postgres real)', () => {
  const dbName = `preciosas_promo_${randomUUID().replace(/-/g, '').slice(0, 10)}`
  let admin: DataSource
  let ds: DataSource

  const ids = {
    user: randomUUID(),
    customer: randomUUID(),
    category: randomUUID(),
    model: randomUUID(),
    order: randomUUID(),
    item: randomUUID(),
    promo: randomUUID()
  }
  const run = async (dir: 'up' | 'down') => {
    const qr = ds.createQueryRunner()
    await qr.startTransaction()
    await new CreatePromotions1789081900000()[dir](qr)
    await qr.commitTransaction()
    await qr.release()
  }
  const tableExists = async (t: string) =>
    (
      await ds.query(
        `SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1`,
        [t]
      )
    ).length === 1

  const promo = (
    kind: string,
    startsAt = 'now()',
    endsAt = `now() + interval '1 day'`
  ) =>
    ds.query(
      `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by)
       VALUES (uuid_generate_v4(), 'P', $1, ${startsAt}, ${endsAt}, $2) RETURNING id`,
      [kind, ids.user]
    )
  const target = (
    promotionId: string,
    f: {
      model?: string | null
      category?: string | null
      value?: number
      limit?: number | null
      consumed?: number
    }
  ) =>
    ds.query(
      `INSERT INTO promotion_targets (id, promotion_id, product_model_id, category_id, value, unit_limit, units_consumed)
       VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6)`,
      [
        promotionId,
        f.model ?? null,
        f.category ?? null,
        f.value ?? 10,
        f.limit ?? null,
        f.consumed ?? 0
      ]
    )

  beforeAll(async () => {
    admin = await new DataSource({ ...conn, database: 'postgres' }).initialize()
    await admin.query(`CREATE DATABASE "${dbName}"`)
    ds = await new DataSource({
      ...conn,
      database: dbName,
      migrations: migrations.filter(
        (mig) =>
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
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [ids.user, `${ids.user}@teste.local`]
    )
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Cliente','11987654321')`,
      [ids.customer]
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
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, assigned_by, status, items_key)
       VALUES ($1,'AAAAAA',$2,'NEAREST','NEW','k')`,
      [ids.order, ids.customer]
    )
    await ds.query(
      `INSERT INTO order_items (id, order_id, product_model_id, quantity, unit_price)
       VALUES ($1,$2,$3,1,99.90)`,
      [ids.item, ids.order, ids.model]
    )
    await run('up')
  })

  afterAll(async () => {
    await ds?.destroy()
    await admin?.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)
    await admin?.destroy()
  })

  it('backfill: itens existentes ganham base_price = unit_price; promoção e alvo nulos', async () => {
    const [it] = await ds.query(
      `SELECT base_price, unit_price, promotion_id, promotion_target_id FROM order_items WHERE id=$1`,
      [ids.item]
    )
    expect(it.base_price).toBe('99.90')
    expect(it.unit_price).toBe('99.90')
    expect(it.promotion_id).toBeNull()
    expect(it.promotion_target_id).toBeNull()
  })

  it('aceita alvos válidos de cada tipo', async () => {
    const [{ id: fixed }] = await promo('FIXED_PRICE')
    await expect(
      target(fixed, { model: ids.model, value: 80, limit: 5 })
    ).resolves.toBeDefined()
    const [{ id: pct }] = await promo('PERCENT_OFF')
    await expect(
      target(pct, { model: ids.model, value: 100, limit: 5, consumed: 5 })
    ).resolves.toBeDefined()
    await expect(
      target(pct, { category: ids.category, value: 15 })
    ).resolves.toBeDefined()
    await expect(target(pct, { value: 99.99 })).resolves.toBeDefined()
  })

  it('CHECKs recusam combinações inválidas', async () => {
    const [{ id: fixed }] = await promo('FIXED_PRICE')
    const [{ id: pct }] = await promo('PERCENT_OFF')
    // modelo e categoria juntos
    await expect(
      target(pct, { model: ids.model, category: ids.category })
    ).rejects.toThrow()
    // preço fixo exige modelo
    await expect(target(fixed, { category: ids.category })).rejects.toThrow()
    await expect(target(fixed, {})).rejects.toThrow()
    // limite só com modelo
    await expect(
      target(pct, { category: ids.category, limit: 3 })
    ).rejects.toThrow()
    await expect(target(pct, { limit: 3 })).rejects.toThrow()
    // consumido acima do limite
    await expect(
      target(pct, { model: ids.model, limit: 2, consumed: 3 })
    ).rejects.toThrow()
    // valor > 0
    await expect(target(pct, { model: ids.model, value: 0 })).rejects.toThrow()
    await expect(
      target(fixed, { model: ids.model, value: -1 })
    ).rejects.toThrow()
    // percentual <= 100
    await expect(
      target(pct, { model: ids.model, value: 100.01 })
    ).rejects.toThrow()
    // kind inválido
    await expect(promo('OUTRO')).rejects.toThrow()
    // ends_at > starts_at
    await expect(promo('PERCENT_OFF', 'now()', 'now()')).rejects.toThrow()
    await expect(
      promo('PERCENT_OFF', 'now()', `now() - interval '1 hour'`)
    ).rejects.toThrow()
  })

  it('apagar a promoção apaga os alvos; apagar o alvo zera a referência no item', async () => {
    const [{ id: p }] = await promo('PERCENT_OFF')
    await target(p, { model: ids.model, value: 10 })
    const [{ id: tid }] = await ds.query(
      `SELECT id FROM promotion_targets WHERE promotion_id=$1`,
      [p]
    )
    await ds.query(
      `UPDATE order_items SET promotion_id=$1, promotion_target_id=$2 WHERE id=$3`,
      [p, tid, ids.item]
    )
    await ds.query(`DELETE FROM promotions WHERE id=$1`, [p])
    expect(
      await ds.query(`SELECT 1 FROM promotion_targets WHERE promotion_id=$1`, [
        p
      ])
    ).toHaveLength(0)
    const [it] = await ds.query(
      `SELECT promotion_id, promotion_target_id FROM order_items WHERE id=$1`,
      [ids.item]
    )
    expect(it.promotion_target_id).toBeNull()
    expect(it.promotion_id).toBeNull()
  })

  it('down remove tabelas e colunas; up de novo refaz o backfill', async () => {
    await ds.query(`DELETE FROM promotions`)
    await run('down')
    expect(await tableExists('promotions')).toBe(false)
    expect(await tableExists('promotion_targets')).toBe(false)
    const cols = await ds.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name='order_items' AND column_name IN ('base_price','promotion_id','promotion_target_id')`
    )
    expect(cols).toHaveLength(0)
    await run('up')
    expect(await tableExists('promotions')).toBe(true)
    const [it] = await ds.query(
      `SELECT base_price FROM order_items WHERE id=$1`,
      [ids.item]
    )
    expect(it.base_price).toBe('99.90')
  })
})
