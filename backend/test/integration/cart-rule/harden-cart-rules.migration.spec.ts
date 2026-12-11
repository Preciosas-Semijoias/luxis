import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { migrations } from '@/shared/infra/database/migrations'
import { HardenCartRules1789082200000 } from '@/shared/infra/database/migrations/1789082200000-HardenCartRules'

/**
 * Migração de endurecimento das regras de carrinho contra um Postgres REAL:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 harden-cart-rules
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

d('HardenCartRules (Postgres real)', () => {
  const dbName = `preciosas_hcr_${randomUUID().replace(/-/g, '').slice(0, 10)}`
  let admin: DataSource
  let ds: DataSource

  const ids = {
    user: randomUUID(),
    customer: randomUUID(),
    category: randomUUID(),
    model: randomUUID(),
    order: randomUUID(),
    item: randomUUID(),
    couponNull: randomUUID(),
    couponTwo: randomUUID(),
    autoNull: randomUUID(),
    messyCode: randomUUID()
  }
  const run = async (dir: 'up' | 'down') => {
    const qr = ds.createQueryRunner()
    await qr.startTransaction()
    await new HardenCartRules1789082200000()[dir](qr)
    await qr.commitTransaction()
    await qr.release()
  }
  const insertRule = (
    id: string,
    code: string | null,
    perCustomer: number | null,
    maxUses: number | null = null
  ) =>
    ds.query(
      `INSERT INTO cart_rules (id, name, kind, code, starts_at, ends_at, max_uses, per_customer_uses, params, created_by)
       VALUES ($1, 'R', 'ORDER_DISCOUNT', $2, now(), now() + interval '1 day', $3, $4, '{}'::jsonb, $5)`,
      [id, code, maxUses, perCustomer, ids.user]
    )
  const newRule = (code: string | null, maxUses: number | null = null) =>
    insertRule(randomUUID(), code, null, maxUses)

  beforeAll(async () => {
    admin = await new DataSource({ ...conn, database: 'postgres' }).initialize()
    await admin.query(`CREATE DATABASE "${dbName}"`)
    ds = await new DataSource({
      ...conn,
      database: dbName,
      migrations: migrations.filter(
        (mig) => mig !== HardenCartRules1789082200000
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
    // dados antigos que a migração precisa acertar
    await insertRule(ids.couponNull, 'NATAL10', null)
    await insertRule(ids.couponTwo, 'DOIS', 2)
    await insertRule(ids.autoNull, null, null)
    await insertRule(ids.messyCode, '  vip50 ', 1)
    await ds.query(`UPDATE order_items SET discount = -5 WHERE id = $1`, [
      ids.item
    ])
    await run('up')
  })

  afterAll(async () => {
    await ds?.destroy()
    await admin?.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)
    await admin?.destroy()
  })

  const perCustomerOf = async (id: string) =>
    (
      await ds.query(`SELECT per_customer_uses FROM cart_rules WHERE id=$1`, [
        id
      ])
    )[0].per_customer_uses

  it('cupom sem limite por cliente vira 1; os demais ficam como estavam', async () => {
    expect(await perCustomerOf(ids.couponNull)).toBe(1)
    expect(await perCustomerOf(ids.couponTwo)).toBe(2)
    expect(await perCustomerOf(ids.autoNull)).toBeNull()
  })

  it('normaliza o código antigo e o desconto negativo do item', async () => {
    const [r] = await ds.query(`SELECT code FROM cart_rules WHERE id=$1`, [
      ids.messyCode
    ])
    expect(r.code).toBe('VIP50')
    const [it] = await ds.query(
      `SELECT discount FROM order_items WHERE id=$1`,
      [ids.item]
    )
    expect(it.discount).toBe('0.00')
  })

  it('CHECKs novos recusam max_uses 0, código fora do padrão e desconto negativo', async () => {
    await expect(newRule(null, 0)).rejects.toThrow()
    await expect(newRule('minusculo')).rejects.toThrow()
    await expect(newRule(' ESPACO')).rejects.toThrow()
    await expect(newRule('OK_CODE', 1)).resolves.toBeDefined()
    await expect(
      ds.query(`UPDATE order_items SET discount = -0.01 WHERE id = $1`, [
        ids.item
      ])
    ).rejects.toThrow()
  })

  it('apagar a cliente leva a lista de exclusivas junto (cascata)', async () => {
    const customer = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Excl','11987654322')`,
      [customer]
    )
    await ds.query(
      `INSERT INTO cart_rule_customers (rule_id, customer_id) VALUES ($1,$2)`,
      [ids.couponTwo, customer]
    )
    await ds.query(`DELETE FROM customers WHERE id=$1`, [customer])
    expect(
      await ds.query(`SELECT 1 FROM cart_rule_customers WHERE customer_id=$1`, [
        customer
      ])
    ).toHaveLength(0)
  })

  it('down devolve a FK sem cascata e tira os CHECKs; up de novo refaz', async () => {
    await run('down')
    const bad = randomUUID()
    await insertRule(bad, 'baixo', 1, 0)
    const customer = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Excl2','11987654323')`,
      [customer]
    )
    await ds.query(
      `INSERT INTO cart_rule_customers (rule_id, customer_id) VALUES ($1,$2)`,
      [ids.couponTwo, customer]
    )
    await expect(
      ds.query(`DELETE FROM customers WHERE id=$1`, [customer])
    ).rejects.toThrow()
    await ds.query(`DELETE FROM cart_rule_customers WHERE customer_id=$1`, [
      customer
    ])
    await ds.query(`DELETE FROM cart_rules WHERE id=$1`, [bad])
    // códigos que só diferem em espaços: o up falha com mensagem clara e não muda nada
    const a = randomUUID()
    const b = randomUUID()
    await insertRule(a, 'dup', 1)
    await insertRule(b, ' DUP', 1)
    const qr = ds.createQueryRunner()
    await qr.startTransaction()
    await expect(new HardenCartRules1789082200000().up(qr)).rejects.toThrow(
      /colidem.*DUP/
    )
    await qr.rollbackTransaction()
    await qr.release()
    await ds.query(`DELETE FROM cart_rules WHERE id IN ($1, $2)`, [a, b])
    await run('up')
    await expect(newRule(null, 0)).rejects.toThrow()
  })
})
