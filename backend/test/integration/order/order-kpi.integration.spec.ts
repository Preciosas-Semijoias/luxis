import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { OrderReadTypeormRepository } from '@/shared/infra/persistence/typeorm/kpi/admin/order-read.typeorm.repository'

/**
 * KPIs de pedidos contra um Postgres REAL já migrado. Ative com:
 *   PRECIOSAS_PG_TEST_DB=preciosas_t28 npm --prefix backend test -- --maxWorkers=1 order-kpi
 * Cada execução usa uma janela de 1 minuto num instante aleatório do passado
 * (dentro da retenção de 24 meses), para não misturar com outros dados.
 */
const dbName = process.env.PRECIOSAS_PG_TEST_DB
const d = dbName ? describe : describe.skip

d('KPIs de orders (Postgres real)', () => {
  let ds: DataSource
  let repo: OrderReadTypeormRepository
  let t0: Date
  const at = (offsetSec: number) => new Date(t0.getTime() + offsetSec * 1000)
  const window = () => ({ start: at(0), end: at(59) })

  const reseller = async (name: string): Promise<string> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status)
       VALUES ($1, $2, 'KPI', '11912345678', $3, 'x', 'RESELLER', 'Rua', 'ACTIVE')`,
      [id, name, `${id}@teste.local`]
    )
    return id
  }
  const customer = async (): Promise<string> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1, 'Cliente KPI', '11987654321')`,
      [id]
    )
    return id
  }
  const order = async (
    resellerId: string | null,
    status: string,
    createdOffset: number,
    contactedAfterSec: number | null
  ) => {
    const modelId = randomUUID()
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, 'Peça KPI', $2, 10, 'x', $3)`,
      [modelId, randomUUID(), `kpi-${modelId}`]
    )
    const created = at(createdOffset)
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, items_key, reseller_id, assigned_by,
                          status, contacted_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
      [
        randomUUID(),
        Array.from(
          { length: 6 },
          () =>
            'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]
        ).join(''),
        await customer(),
        modelId.replace(/-/g, ''),
        resellerId,
        resellerId ? 'NEAREST' : 'FALLBACK_ADMIN',
        status,
        contactedAfterSec === null
          ? null
          : new Date(created.getTime() + contactedAfterSec * 1000),
        created
      ]
    )
  }

  beforeAll(async () => {
    ds = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 5434),
      username: process.env.DB_USER ?? 'postgres',
      password: process.env.DB_PASSWORD ?? 'postgres',
      database: dbName,
      synchronize: false
    })
    await ds.initialize()
    repo = new OrderReadTypeormRepository(ds)
    // entre 31 e ~330 dias atrás, com segundos zerados
    const days = 31 + Math.floor(Math.random() * 300)
    const base = new Date(Date.now() - days * 86_400_000)
    base.setSeconds(0, 0)
    t0 = base
  })
  afterAll(async () => {
    await ds?.destroy()
  })

  it('resumo: conversão, tempo médio até o contato e % na administração', async () => {
    const r1 = await reseller('Rita')
    await order(r1, 'CONFIRMED', 1, 600)
    await order(r1, 'CONTACTED', 2, 1200)
    await order(r1, 'NEW', 3, null)
    await order(r1, 'LOST', 4, 1800)
    await order(null, 'NEW', 5, null)

    const s = await repo.summary(window())
    expect(s).toEqual({
      totalOrders: 5,
      soldOrders: 1,
      conversionPercent: 20,
      avgFirstContactSeconds: 1200,
      adminOrders: 1,
      adminPercent: 20
    })
  })

  it('por revendedora: recebidos, vendidos, conversão e tempo médio', async () => {
    const rows = await repo.byReseller(window())
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      resellerName: 'Rita KPI',
      receivedOrders: 4,
      soldOrders: 1,
      conversionPercent: 25,
      avgFirstContactSeconds: 1200
    })
    // a administração (sem revendedora) não vira linha
    expect(rows.every((r) => r.resellerId)).toBe(true)
  })

  it('o período recorta pela criação: janela vazia dá zeros e tempo nulo', async () => {
    const vazio = {
      start: new Date(t0.getTime() - 3_600_000),
      end: new Date(t0.getTime() - 1_800_000)
    }
    expect(await repo.summary(vazio)).toEqual({
      totalOrders: 0,
      soldOrders: 0,
      conversionPercent: 0,
      avgFirstContactSeconds: null,
      adminOrders: 0,
      adminPercent: 0
    })
    expect(await repo.byReseller(vazio)).toEqual([])
  })

  it('sem nenhum contato no período: tempo médio nulo, sem dividir por zero', async () => {
    const r2 = await reseller('Sara')
    const t1 = new Date(t0.getTime() + 3_600_000)
    const original = t0
    t0 = t1
    try {
      await order(r2, 'NEW', 1, null)
      const s = await repo.summary({
        start: t1,
        end: new Date(t1.getTime() + 59_000)
      })
      expect(s.totalOrders).toBe(1)
      expect(s.avgFirstContactSeconds).toBeNull()
      expect(s.conversionPercent).toBe(0)
    } finally {
      t0 = original
    }
  })
})
