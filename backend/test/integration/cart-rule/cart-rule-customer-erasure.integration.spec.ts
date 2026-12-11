import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import type { DataSource } from 'typeorm'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { CustomerTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Caminho do apagamento da cliente (LGPD: `customers.delete`) com a cliente em
 * regra exclusiva, contra Postgres REAL:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 cart-rule-customer-erasure
 */
const d = pgEnabled ? describe : describe.skip

d('apagar cliente em regra exclusiva (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let customers: CustomerTypeOrmRepository
  const userId = randomUUID()

  beforeAll(async () => {
    const t = await createMigratedTempDb([])
    ds = t.ds
    drop = t.drop
    customers = new CustomerTypeOrmRepository(
      ds.getRepository(CustomerTypeOrmEntity)
    )
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
  })
  afterAll(async () => {
    await drop?.()
  })

  const customer = async (phone: string): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Cliente',$2)`,
      [id, phone]
    )
    return id
  }
  const rule = async (): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO cart_rules (id, name, kind, code, starts_at, ends_at, per_customer_uses, params, created_by)
       VALUES ($1,'R','ORDER_DISCOUNT',$2,now(), now() + interval '1 day',1,'{}'::jsonb,$3)`,
      [id, `C${id.slice(0, 8).toUpperCase()}`, userId]
    )
    return id
  }

  it('cliente na lista de exclusivas é apagada e a linha da lista some', async () => {
    const id = await customer('11987654331')
    const ruleId = await rule()
    await ds.query(
      `INSERT INTO cart_rule_customers (rule_id, customer_id) VALUES ($1,$2)`,
      [ruleId, id]
    )
    await expect(customers.delete(id)).resolves.toBeUndefined()
    expect(
      await ds.query(`SELECT 1 FROM customers WHERE id=$1`, [id])
    ).toHaveLength(0)
    expect(
      await ds.query(`SELECT 1 FROM cart_rule_customers WHERE rule_id=$1`, [
        ruleId
      ])
    ).toHaveLength(0)
  })

  it('cliente com pedido aberto e resgate (sem venda) também é apagada', async () => {
    const id = await customer('11987654332')
    const ruleId = await rule()
    const orderId = randomUUID()
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, assigned_by, status, items_key)
       VALUES ($1,'ZZZZZZ',$2,'NEAREST','CONFIRMED','k2')`,
      [orderId, id]
    )
    await ds.query(
      `INSERT INTO cart_rule_redemptions (id, rule_id, order_id, customer_id, discount)
       VALUES (uuid_generate_v4(), $1, $2, $3, 5.00)`,
      [ruleId, orderId, id]
    )
    await expect(customers.delete(id)).resolves.toBeUndefined()
    expect(
      await ds.query(`SELECT 1 FROM cart_rule_redemptions WHERE rule_id=$1`, [
        ruleId
      ])
    ).toHaveLength(0)
  })
})
