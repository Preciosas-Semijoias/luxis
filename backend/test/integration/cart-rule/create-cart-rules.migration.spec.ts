import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { migrations } from '@/shared/infra/database/migrations'
import { CreateCartRules1789082000000 } from '@/shared/infra/database/migrations/1789082000000-CreateCartRules'
import { AddConfirmedDiscount1789082100000 } from '@/shared/infra/database/migrations/1789082100000-AddConfirmedDiscount'
import { AddCampaignLinks1789082700000 } from '@/shared/infra/database/migrations/1789082700000-AddCampaignLinks'
import { HardenCartRules1789082200000 } from '@/shared/infra/database/migrations/1789082200000-HardenCartRules'

/**
 * Migração de regras de carrinho contra um Postgres REAL. Ative com:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 create-cart-rules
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

d('CreateCartRules (Postgres real)', () => {
  const dbName = `preciosas_cr_${randomUUID().replace(/-/g, '').slice(0, 10)}`
  let admin: DataSource
  let ds: DataSource

  const ids = {
    user: randomUUID(),
    customer: randomUUID(),
    category: randomUUID(),
    model: randomUUID(),
    order: randomUUID(),
    item: randomUUID()
  }
  const run = async (dir: 'up' | 'down') => {
    const qr = ds.createQueryRunner()
    await qr.startTransaction()
    await new CreateCartRules1789082000000()[dir](qr)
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

  const rule = async (
    f: {
      kind?: string
      code?: string | null
      startsAt?: string
      endsAt?: string
      maxUses?: number | null
      consumed?: number
      perCustomer?: number | null
    } = {}
  ): Promise<string> => {
    const rows = await ds.query(
      `INSERT INTO cart_rules (id, name, kind, code, starts_at, ends_at, max_uses, uses_consumed, per_customer_uses, params, created_by)
       VALUES (uuid_generate_v4(), 'R', $1, $2, ${f.startsAt ?? 'now()'}, ${f.endsAt ?? `now() + interval '1 day'`}, $3, $4, $5, '{}'::jsonb, $6)
       RETURNING id`,
      [
        f.kind ?? 'ORDER_DISCOUNT',
        f.code ?? null,
        f.maxUses ?? null,
        f.consumed ?? 0,
        f.perCustomer ?? null,
        ids.user
      ]
    )
    return rows[0].id
  }

  beforeAll(async () => {
    admin = await new DataSource({ ...conn, database: 'postgres' }).initialize()
    await admin.query(`CREATE DATABASE "${dbName}"`)
    ds = await new DataSource({
      ...conn,
      database: dbName,
      migrations: migrations.filter(
        (mig) =>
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

  it('itens existentes ganham discount = 0', async () => {
    const [it] = await ds.query(
      `SELECT discount FROM order_items WHERE id=$1`,
      [ids.item]
    )
    expect(it.discount).toBe('0.00')
  })

  it('aceita regras válidas de cada tipo, com defaults', async () => {
    for (const kind of ['ORDER_DISCOUNT', 'BUY_X_GET_Y', 'BUNDLE']) {
      await expect(rule({ kind })).resolves.toBeDefined()
    }
    const id = await rule({ maxUses: 5, consumed: 5, perCustomer: 1 })
    const [r] = await ds.query(`SELECT * FROM cart_rules WHERE id=$1`, [id])
    expect(r.stackable).toBe(true)
    expect(r.priority).toBe(100)
    expect(r.uses_consumed).toBe(5)
    expect(r.exclude_promoted).toBe(false)
    expect(r.first_purchase_only).toBe(false)
    expect(r.scope).toEqual({ models: [], categories: [], all: false })
  })

  it('CHECKs recusam combinações inválidas', async () => {
    await expect(rule({ kind: 'OUTRO' })).rejects.toThrow()
    await expect(rule({ startsAt: 'now()', endsAt: 'now()' })).rejects.toThrow()
    await expect(
      rule({ endsAt: `now() - interval '1 hour'` })
    ).rejects.toThrow()
    await expect(rule({ maxUses: 2, consumed: 3 })).rejects.toThrow()
    await expect(rule({ perCustomer: 0 })).rejects.toThrow()
  })

  it('código único sem diferenciar maiúsculas; vários sem código', async () => {
    await rule({ code: 'Natal10' })
    await expect(rule({ code: 'NATAL10' })).rejects.toThrow()
    await expect(rule({ code: 'natal10' })).rejects.toThrow()
    await rule()
    await rule()
  })

  it('exclusiva de clientes: PK composta e cascata', async () => {
    const id = await rule()
    await ds.query(
      `INSERT INTO cart_rule_customers (rule_id, customer_id) VALUES ($1,$2)`,
      [id, ids.customer]
    )
    await expect(
      ds.query(
        `INSERT INTO cart_rule_customers (rule_id, customer_id) VALUES ($1,$2)`,
        [id, ids.customer]
      )
    ).rejects.toThrow()
    await ds.query(`DELETE FROM cart_rules WHERE id=$1`, [id])
    expect(
      await ds.query(`SELECT 1 FROM cart_rule_customers WHERE rule_id=$1`, [id])
    ).toHaveLength(0)
  })

  it('resgates: único por (regra, pedido); aplicadas ao pedido sobrevivem à regra', async () => {
    const id = await rule({ code: 'RESG' })
    const redeem = () =>
      ds.query(
        `INSERT INTO cart_rule_redemptions (id, rule_id, order_id, customer_id, discount)
         VALUES (uuid_generate_v4(), $1, $2, $3, 10.50)`,
        [id, ids.order, ids.customer]
      )
    await redeem()
    await expect(redeem()).rejects.toThrow()
    await ds.query(
      `INSERT INTO order_applied_rules (id, order_id, rule_id, code, name, total_discount)
       VALUES (uuid_generate_v4(), $1, $2, 'RESG', 'Regra', 10.50)`,
      [ids.order, id]
    )
    await ds.query(`DELETE FROM cart_rule_redemptions WHERE rule_id=$1`, [id])
    await ds.query(`DELETE FROM cart_rules WHERE id=$1`, [id])
    const [a] = await ds.query(
      `SELECT rule_id, code, total_discount FROM order_applied_rules WHERE order_id=$1`,
      [ids.order]
    )
    expect(a.rule_id).toBeNull()
    expect(a.code).toBe('RESG')
    expect(a.total_discount).toBe('10.50')
  })

  it('down remove tabelas e coluna; up de novo refaz', async () => {
    await ds.query(`DELETE FROM order_applied_rules`)
    await ds.query(`DELETE FROM cart_rules`)
    await run('down')
    for (const t of [
      'cart_rules',
      'cart_rule_customers',
      'cart_rule_redemptions',
      'order_applied_rules'
    ]) {
      expect(await tableExists(t)).toBe(false)
    }
    const cols = await ds.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name='order_items' AND column_name='discount'`
    )
    expect(cols).toHaveLength(0)
    await run('up')
    expect(await tableExists('cart_rules')).toBe(true)
    const [it] = await ds.query(
      `SELECT discount FROM order_items WHERE id=$1`,
      [ids.item]
    )
    expect(it.discount).toBe('0.00')
  })
})
