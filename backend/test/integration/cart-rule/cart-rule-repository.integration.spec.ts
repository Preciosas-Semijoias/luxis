import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import type { DataSource, EntityManager } from 'typeorm'
import { CartRuleTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Repositório de regras de carrinho contra Postgres REAL:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 cart-rule-repository.integration
 */
const d = pgEnabled ? describe : describe.skip

d('CartRuleTypeOrmRepository (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: CartRuleTypeOrmRepository
  const userId = randomUUID()
  const customerId = randomUUID() as UUID
  const otherCustomerId = randomUUID() as UUID
  const NOW = new Date('2026-12-06T12:00:00Z')

  const rule = async (
    over: {
      code?: string | null
      startsAt?: string
      endsAt?: string
      endedAt?: string | null
      maxUses?: number | null
      consumed?: number
      perCustomer?: number | null
      firstPurchase?: boolean
    } = {}
  ) => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO cart_rules (id, name, kind, code, starts_at, ends_at, ended_at,
                               max_uses, uses_consumed, per_customer_uses, params, created_by, first_purchase_only)
       VALUES ($1,'R','ORDER_DISCOUNT',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        id,
        over.code ?? null,
        new Date(over.startsAt ?? '2026-12-01T00:00:00Z'),
        new Date(over.endsAt ?? '2026-12-31T00:00:00Z'),
        over.endedAt ? new Date(over.endedAt) : null,
        over.maxUses ?? null,
        over.consumed ?? 0,
        over.perCustomer ?? null,
        JSON.stringify({ discountKind: 'PERCENT', value: '10' }),
        userId,
        over.firstPurchase ?? false
      ]
    )
    return id
  }
  const order = async (status: string, custId: UUID = customerId) => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, items_key, assigned_by, status)
       VALUES ($1,$2,$3,$4,'FALLBACK_ADMIN',$5)`,
      [id, id.slice(0, 6).toUpperCase(), custId, id.replace(/-/g, ''), status]
    )
    return id
  }
  const applied = async (orderId: string, ruleId: string) => {
    await ds.query(
      `INSERT INTO order_applied_rules (id, order_id, rule_id, code, name, total_discount)
       VALUES ($1,$2,$3,NULL,'R',10)`,
      [randomUUID(), orderId, ruleId]
    )
  }
  const ids = async (code: string | null = null, cust: UUID | null = null) =>
    (await repo.findActive(NOW, code, cust)).map((r) => r.id)
  const tx = <T>(fn: (m: EntityManager) => Promise<T>) => ds.transaction(fn)

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    repo = new CartRuleTypeOrmRepository(ds)
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Cli','11912345678'), ($2,'Out','11912345679')`,
      [customerId, otherCustomerId]
    )
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM cart_rule_redemptions`)
    await ds.query(`DELETE FROM order_applied_rules`)
    await ds.query(`DELETE FROM sales`)
    await ds.query(`DELETE FROM order_items`)
    await ds.query(`DELETE FROM orders`)
    await ds.query(`DELETE FROM cart_rules`)
  })

  it('automáticas só dentro da janela [starts_at, ends_at) e não encerradas', async () => {
    const ok = await rule({
      startsAt: '2026-12-06T12:00:00Z',
      endsAt: '2026-12-07T00:00:00Z'
    })
    await rule({
      startsAt: '2026-12-06T12:00:01Z',
      endsAt: '2026-12-08T00:00:00Z'
    })
    await rule({
      startsAt: '2026-12-01T00:00:00Z',
      endsAt: '2026-12-06T12:00:00Z'
    })
    await rule({ endedAt: '2026-12-05T00:00:00Z' })
    expect(await ids()).toEqual([ok])
  })

  it('fronteiras valem em qualquer fuso do Node (offsets explícitos)', async () => {
    await ds.query(
      `INSERT INTO cart_rules (id, name, kind, starts_at, ends_at, params, created_by)
       VALUES ($1,'R','ORDER_DISCOUNT',$2,$3,'{}',$4)`,
      [
        randomUUID(),
        '2026-12-06T12:00:00-03:00',
        '2026-12-06T18:00:00-03:00',
        userId
      ]
    )
    const at = async (iso: string) =>
      (await repo.findActive(new Date(iso), null, null)).length
    expect(await at('2026-12-06T14:59:59Z')).toBe(0)
    expect(await at('2026-12-06T15:00:00Z')).toBe(1)
    expect(await at('2026-12-06T20:59:59Z')).toBe(1)
    expect(await at('2026-12-06T21:00:00Z')).toBe(0)
  })

  it('cupom: vem pelo código normalizado mesmo fora da vigência; desconhecido não traz linha; cupom sem informar não entra', async () => {
    const live = await rule({ code: 'BEMVINDA' })
    const old = await rule({ code: 'VELHO', endsAt: '2026-12-06T12:00:00Z' })
    const ended = await rule({ code: 'ENC', endedAt: '2026-12-05T00:00:00Z' })
    expect(await ids()).toEqual([])
    expect(await ids('  bemvinda ')).toEqual([live])
    expect(await ids('velho')).toEqual([old])
    expect(await ids('enc')).toEqual([ended])
    expect(await ids('naoexiste')).toEqual([])
    expect(await ids('   ')).toEqual([])
  })

  it('reserved conta só pedidos NEW/CONTACTED e não vaza entre regras', async () => {
    const a = await rule()
    const b = await rule()
    for (const s of ['NEW', 'CONTACTED', 'CONFIRMED', 'LOST', 'EXPIRED'])
      await applied(await order(s), a)
    await applied(await order('NEW'), b)
    const rows = await repo.findActive(NOW, null, null)
    expect(rows.find((r) => r.id === a)?.reserved).toBe(2)
    expect(rows.find((r) => r.id === b)?.reserved).toBe(1)
  })

  it('pedido NEW deixa de contar na reserva depois de 48 h; CONTACTED segue', async () => {
    const a = await rule()
    for (const s of ['NEW', 'CONTACTED']) await applied(await order(s), a)
    await ds.query(`UPDATE orders SET created_at = now() - interval '49 hours'`)
    const [row] = await repo.findActive(NOW, null, null)
    expect(row?.reserved).toBe(1)
  })

  it('exclusivas: lista de clientes vem na regra; sem linhas = null', async () => {
    const free = await rule()
    const vip = await rule()
    await ds.query(
      `INSERT INTO cart_rule_customers (rule_id, customer_id) VALUES ($1,$2)`,
      [vip, otherCustomerId]
    )
    const rows = await repo.findActive(NOW, null, customerId)
    expect(rows.find((r) => r.id === free)?.eligibleCustomerIds).toBeNull()
    expect(rows.find((r) => r.id === vip)?.eligibleCustomerIds).toEqual([
      otherCustomerId
    ])
  })

  it('exhausted: limite total ou limite por cliente atingido', async () => {
    const total = await rule({ maxUses: 2, consumed: 2 })
    const per = await rule({ perCustomer: 1 })
    const free = await rule({ maxUses: 5, consumed: 1 })
    await tx(async (m) =>
      repo.consume(m, per, customerId, await order('NEW'), '5.00')
    )
    const mine = await repo.findActive(NOW, null, customerId)
    expect(mine.find((r) => r.id === total)?.exhausted).toBe(true)
    expect(mine.find((r) => r.id === per)?.exhausted).toBe(true)
    expect(mine.find((r) => r.id === per)?.customerRedemptions).toBe(1)
    expect(mine.find((r) => r.id === free)?.exhausted).toBe(false)
    const other = await repo.findActive(NOW, null, otherCustomerId)
    expect(other.find((r) => r.id === per)?.exhausted).toBe(false)
  })

  it('primeira compra: sem venda, com venda confirmada e só pendente/cancelada', async () => {
    const sale = (status: string, cust: UUID) =>
      ds.query(
        `INSERT INTO sales (id, customer_id, reseller_id, product_ids, sale_date, total_amount,
                            payment_method, number_installments, installments_interval, status)
         VALUES ($1,$2,$3,'{}',CURRENT_DATE,10,'PIX',1,30,$4)`,
        [randomUUID(), cust, userId, status]
      )
    expect(await repo.hasConfirmedSale(customerId)).toBe(false)
    await sale('PENDING', customerId)
    await sale('CANCELLED', customerId)
    expect(await repo.hasConfirmedSale(customerId)).toBe(false)
    await sale('CONFIRMED', customerId)
    expect(await repo.hasConfirmedSale(customerId)).toBe(true)
    expect(await repo.hasConfirmedSale(otherCustomerId)).toBe(false)
  })

  it('primeira compra: pedido já CONFIRMED (venda ainda não criada ou PENDING) também conta', async () => {
    await order('NEW')
    await order('CONTACTED')
    await order('LOST')
    expect(await repo.hasConfirmedSale(customerId)).toBe(false)
    await order('CONFIRMED')
    expect(await repo.hasConfirmedSale(customerId)).toBe(true)
    expect(await repo.hasConfirmedSale(otherCustomerId)).toBe(false)
  })

  describe('consume/release', () => {
    const uses = async (id: string) =>
      (
        await ds.query(`SELECT uses_consumed FROM cart_rules WHERE id=$1`, [id])
      )[0].uses_consumed as number
    const redemptions = async (id: string) =>
      (
        await ds.query(
          `SELECT COUNT(*)::int AS n FROM cart_rule_redemptions WHERE rule_id=$1`,
          [id]
        )
      )[0].n as number

    it('consome, grava o resgate e é idempotente por (regra, pedido)', async () => {
      const r = await rule({ maxUses: 5 })
      const o = await order('NEW')
      expect(await tx((m) => repo.consume(m, r, customerId, o, '12.50'))).toBe(
        true
      )
      expect(await tx((m) => repo.consume(m, r, customerId, o, '12.50'))).toBe(
        true
      )
      expect(await uses(r)).toBe(1)
      expect(await redemptions(r)).toBe(1)
    })

    it('duas confirmações disputando a última unidade: só uma passa', async () => {
      const r = await rule({ maxUses: 1 })
      const [o1, o2] = [await order('NEW'), await order('NEW', otherCustomerId)]
      const res = await Promise.all([
        tx((m) => repo.consume(m, r, customerId, o1, '1.00')),
        tx((m) => repo.consume(m, r, otherCustomerId, o2, '1.00'))
      ])
      expect(res.filter(Boolean)).toHaveLength(1)
      expect(await uses(r)).toBe(1)
      expect(await redemptions(r)).toBe(1)
    })

    it('limite por cliente sob concorrência: a mesma cliente só resgata o permitido', async () => {
      const r = await rule({ perCustomer: 1 })
      const os = [await order('NEW'), await order('NEW'), await order('NEW')]
      const res = await Promise.all(
        os.map((o) => tx((m) => repo.consume(m, r, customerId, o, '1.00')))
      )
      expect(res.filter(Boolean)).toHaveLength(1)
      expect(await uses(r)).toBe(1)
      const other = await order('NEW', otherCustomerId)
      expect(
        await tx((m) => repo.consume(m, r, otherCustomerId, other, '1.00'))
      ).toBe(true)
    })

    it('regra sem nenhum limite também grava o resgate e sobe o contador; release desfaz', async () => {
      const r = await rule()
      const o = await order('NEW')
      expect(await tx((m) => repo.consume(m, r, customerId, o, '3.00'))).toBe(
        true
      )
      expect(await uses(r)).toBe(1)
      expect(await redemptions(r)).toBe(1)
      await tx((m) => repo.release(m, r, o))
      expect(await uses(r)).toBe(0)
      expect(await redemptions(r)).toBe(0)
    })

    it('primeira compra é consumida uma vez por cliente, mesmo sem limite por cliente, e sob concorrência', async () => {
      const r = await rule({ firstPurchase: true })
      const os = [await order('NEW'), await order('NEW'), await order('NEW')]
      const res = await Promise.all(
        os.map((o) => tx((m) => repo.consume(m, r, customerId, o, '1.00')))
      )
      expect(res.filter(Boolean)).toHaveLength(1)
      expect(await uses(r)).toBe(1)
      // a lista já mostra a regra como esgotada para quem a usou
      const mine = await repo.findActive(NOW, null, customerId)
      expect(mine.find((x) => x.id === r)?.exhausted).toBe(true)
      const other = await repo.findActive(NOW, null, otherCustomerId)
      expect(other.find((x) => x.id === r)?.exhausted).toBe(false)
      const o2 = await order('NEW', otherCustomerId)
      expect(
        await tx((m) => repo.consume(m, r, otherCustomerId, o2, '1.00'))
      ).toBe(true)
    })

    it('limite total esgotado devolve false sem gravar resgate', async () => {
      const r = await rule({ maxUses: 1, consumed: 1 })
      const o = await order('NEW')
      expect(await tx((m) => repo.consume(m, r, customerId, o, '1.00'))).toBe(
        false
      )
      expect(await redemptions(r)).toBe(0)
      expect(await uses(r)).toBe(1)
    })

    it('regra inexistente devolve false', async () => {
      const o = await order('NEW')
      expect(
        await tx((m) =>
          repo.consume(m, randomUUID() as UUID, customerId, o, '1.00')
        )
      ).toBe(false)
    })

    it('release apaga o resgate e devolve a unidade uma vez só', async () => {
      const r = await rule({ maxUses: 1 })
      const o = await order('NEW')
      await tx((m) => repo.consume(m, r, customerId, o, '1.00'))
      await tx((m) => repo.release(m, r, o))
      await tx((m) => repo.release(m, r, o))
      expect(await uses(r)).toBe(0)
      expect(await redemptions(r)).toBe(0)
      expect(
        await tx((m) => repo.consume(m, r, otherCustomerId, o, '1.00'))
      ).toBe(true)
    })
  })
})
