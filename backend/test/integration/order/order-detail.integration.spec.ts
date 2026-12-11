import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import { OrderTypeOrmRepository } from '@/shared/infra/persistence/typeorm/order/order.typeorm.repository'

/**
 * Leitura do pedido contra um Postgres REAL já migrado: detalhe, conferência por
 * item, listas com resumo dos itens e revendedoras próximas. Ative com
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 PRECIOSAS_PG_TEST_DB=<banco> npx jest --maxWorkers=1 order-detail
 */
const dbName = process.env.PRECIOSAS_PG_TEST_DB
const d = dbName ? describe : describe.skip

const CENTRO = { lat: -23.55, lng: -46.63 }
const PERTO = { lat: CENTRO.lat + 0.05, lng: CENTRO.lng } // ~5,6 km
const MEDIO = { lat: CENTRO.lat + 0.12, lng: CENTRO.lng } // ~13,3 km
const LONGE = { lat: CENTRO.lat + 0.25, lng: CENTRO.lng + 0.25 } // ~37 km

d('leitura do pedido (Postgres real)', () => {
  let ds: DataSource
  let repo: OrderTypeOrmRepository

  const novoModelo = async (nome: string): Promise<UUID> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, $2, $3, 10, 'x', $4)`,
      [id, `${nome} ${id.slice(0, 6)}`, randomUUID(), `m-${id}`]
    )
    return id
  }
  const novaCliente = async (
    coords: { lat: number; lng: number } | null = CENTRO
  ): Promise<UUID> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone, email, cpf_mask, lat, lng)
       VALUES ($1, 'Cliente Teste', '11987654321', $4, '***.***.***-25', $2, $3)`,
      [id, coords?.lat ?? null, coords?.lng ?? null, `${id}@cliente.local`]
    )
    return id
  }
  interface UserOpts {
    coords?: { lat: number; lng: number }
    optIn?: boolean
    status?: string
    name?: string
  }
  const novaRevendedora = async (o: UserOpts = {}): Promise<UUID> => {
    const id = randomUUID()
    const coords = o.coords ?? PERTO
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status,
                          orders_opt_in, lat, lng)
       VALUES ($1, $2, 'Sobrenome', '11912345678', $3, 'x', 'RESELLER', 'Rua', $4, $5, $6, $7)`,
      [
        id,
        o.name ?? 'Rev',
        `${id}@teste.local`,
        o.status ?? 'ACTIVE',
        o.optIn ?? true,
        coords.lat,
        coords.lng
      ]
    )
    return id
  }
  const peca = async (
    modelId: UUID,
    status: 'ASSIGNED' | 'IN_STOCK' | 'SOLD',
    resellerId: UUID | null
  ) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, 5, 10, $5)`,
      [id, `SN-${id}`, modelId, randomUUID(), status]
    )
    if (resellerId) {
      await ds.query(
        `INSERT INTO inventories (reseller_id) VALUES ($1) ON CONFLICT DO NOTHING`,
        [resellerId]
      )
      await ds.query(
        `INSERT INTO inventory_products (reseller_id, product_id) VALUES ($1, $2)`,
        [resellerId, id]
      )
    }
  }
  const pedido = async (
    customerId: UUID,
    resellerId: UUID | null,
    lines: { modelId: UUID; quantity: number; unitPrice: string }[]
  ): Promise<UUID> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO orders (id, code, customer_id, reseller_id, items_key, assigned_by, status)
       VALUES ($1, $2, $3, $4, $5, 'NEAREST', 'NEW')`,
      [
        id,
        randomUUID().slice(0, 6).toUpperCase(),
        customerId,
        resellerId,
        randomUUID().replaceAll('-', '')
      ]
    )
    for (const l of lines) {
      await ds.query(
        `INSERT INTO order_items (id, order_id, product_model_id, quantity, unit_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), id, l.modelId, l.quantity, l.unitPrice]
      )
    }
    return id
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
    repo = new OrderTypeOrmRepository(ds)
  })
  afterAll(async () => {
    await ds?.destroy()
  })

  it('findDetail traz cliente, itens com nome e total; null para id inexistente', async () => {
    const brinco = await novoModelo('Brinco')
    const anel = await novoModelo('Anel')
    const rev = await novaRevendedora()
    const cliente = await novaCliente()
    const id = await pedido(cliente, rev, [
      { modelId: brinco, quantity: 2, unitPrice: '10.00' },
      { modelId: anel, quantity: 1, unitPrice: '25.50' }
    ])
    const det = await repo.findDetail(id)
    expect(det?.customerName).toBe('Cliente Teste')
    expect(det?.customerPhone).toBe('11987654321')
    expect(det?.order.items).toHaveLength(2)
    expect(det?.itemNames[brinco]).toMatch(/^Brinco /)
    expect(det?.itemNames[anel]).toMatch(/^Anel /)
    expect(await repo.findDetail(randomUUID())).toBeNull()
  })

  it('setItemAvailability muda só availability e só no pedido certo', async () => {
    const m = await novoModelo('Colar')
    const cliente = await novaCliente()
    const a = await pedido(cliente, null, [
      { modelId: m, quantity: 3, unitPrice: '5.00' }
    ])
    const b = await pedido(cliente, null, [
      { modelId: m, quantity: 1, unitPrice: '5.00' }
    ])
    const itemA = (await repo.findDetail(a))?.order.items[0]
    await ds.query(
      `UPDATE order_items SET retired_quantity = 2 WHERE id = $1`,
      [itemA?.id]
    )
    expect(
      await repo.setItemAvailability(
        b,
        itemA?.id as string,
        OrderItemAvailability.MISSING
      )
    ).toBe(false)
    expect((await repo.findDetail(a))?.order.items[0].availability).toBe(
      OrderItemAvailability.UNKNOWN
    )
    expect(
      await repo.setItemAvailability(
        a,
        itemA?.id as string,
        OrderItemAvailability.MISSING
      )
    ).toBe(true)
    const depois = (await repo.findDetail(a))?.order.items[0]
    expect(depois).toMatchObject({
      availability: OrderItemAvailability.MISSING,
      retiredQuantity: 2,
      quantity: 3
    })
  })

  describe('nearbyHolders', () => {
    it('lista outras revendedoras do raio com peças ASSIGNED; exclui a dona, quem saiu do opt-in, inativa, fora do raio, sem peça e peça vendida', async () => {
      const m = await novoModelo('Anel')
      const dona = await novaRevendedora({ name: 'Dona' })
      await peca(m, 'ASSIGNED', dona)
      const perto = await novaRevendedora({ name: 'Perto' })
      await peca(m, 'ASSIGNED', perto)
      await peca(m, 'ASSIGNED', perto)
      await peca(m, 'SOLD', perto)
      const medio = await novaRevendedora({ name: 'Medio', coords: MEDIO })
      await peca(m, 'ASSIGNED', medio)
      const semOptIn = await novaRevendedora({ optIn: false })
      await peca(m, 'ASSIGNED', semOptIn)
      const inativa = await novaRevendedora({ status: 'DISABLED' })
      await peca(m, 'ASSIGNED', inativa)
      const longe = await novaRevendedora({ coords: LONGE })
      await peca(m, 'ASSIGNED', longe)
      const soVendida = await novaRevendedora({ name: 'SoVendida' })
      await peca(m, 'SOLD', soVendida)
      const semPeca = await novaRevendedora({ name: 'SemPeca' })
      void semPeca

      const cliente = await novaCliente()
      const r = await repo.nearbyHolders({
        customerId: cliente,
        excludeResellerId: dona,
        modelIds: [m],
        radiusKm: 30
      })
      expect(r.map((x) => [x.modelId, x.resellerName, x.units]).sort()).toEqual(
        [
          [m, 'Perto Sobrenome', 2],
          [m, 'Medio Sobrenome', 1]
        ].sort()
      )
      // só nome e unidades (+ modelo para agrupar): nada de telefone, distância, coordenadas ou id
      expect(Object.keys(r[0]).sort()).toEqual([
        'modelId',
        'resellerName',
        'units'
      ])
    })

    it('sem exclusão (pedido da administração) a dona não existe; sem coordenadas da cliente, lista vazia; raio menor corta', async () => {
      const m = await novoModelo('Brinco')
      const medio = await novaRevendedora({ coords: MEDIO })
      await peca(m, 'ASSIGNED', medio)
      const cliente = await novaCliente()
      const q = (
        customerId: UUID,
        radiusKm: number,
        exclude: UUID | null = null
      ) =>
        repo.nearbyHolders({
          customerId,
          excludeResellerId: exclude,
          modelIds: [m],
          radiusKm
        })
      expect(await q(cliente, 30)).toHaveLength(1)
      expect(await q(cliente, 10)).toHaveLength(0)
      expect(await q(await novaCliente(null), 30)).toEqual([])
      expect(await q(cliente, 30, medio)).toEqual([])
    })

    it('vários modelos numa consulta só e lista vazia de modelos não consulta', async () => {
      const m1 = await novoModelo('A')
      const m2 = await novoModelo('B')
      const rev = await novaRevendedora()
      await peca(m1, 'ASSIGNED', rev)
      await peca(m2, 'ASSIGNED', rev)
      await peca(m2, 'ASSIGNED', rev)
      const cliente = await novaCliente()
      const r = await repo.nearbyHolders({
        customerId: cliente,
        excludeResellerId: null,
        modelIds: [m1, m2],
        radiusKm: 30
      })
      expect(r.find((x) => x.modelId === m1)?.units).toBe(1)
      expect(r.find((x) => x.modelId === m2)?.units).toBe(2)
      expect(
        await repo.nearbyHolders({
          customerId: cliente,
          excludeResellerId: null,
          modelIds: [],
          radiusKm: 30
        })
      ).toEqual([])
    })
  })

  it('listas trazem itemCount, itemsSummary e total', async () => {
    const brinco = await novoModelo('Brinco')
    const anel = await novoModelo('Anel')
    const rev = await novaRevendedora()
    const cliente = await novaCliente()
    await pedido(cliente, rev, [
      { modelId: brinco, quantity: 2, unitPrice: '10.00' },
      { modelId: anel, quantity: 1, unitPrice: '25.50' }
    ])
    const minha = await repo.pageForReseller(rev, 1, 10)
    expect(minha.items).toHaveLength(1)
    expect(minha.items[0].itemCount).toBe(2)
    expect(minha.items[0].total).toBe('45.50')
    expect(minha.items[0].itemsSummary).toMatch(/^1x Anel \w+, 2x Brinco \w+$/)
    const adm = await repo.pageForAdmin({ resellerId: rev, page: 1, limit: 10 })
    expect(adm.items[0]).toMatchObject({ itemCount: 2, total: '45.50' })
    expect(adm.items[0].itemsSummary).toBe(minha.items[0].itemsSummary)
  })
})
