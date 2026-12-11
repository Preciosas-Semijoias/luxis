import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { RouteOrderCommand } from '@/modules/order/domain/repositories/order.repository'
import { OrderTypeOrmRepository } from '@/shared/infra/persistence/typeorm/order/order.typeorm.repository'

/**
 * Checkout com vários itens contra um Postgres REAL já migrado: itens com preço
 * do servidor, atribuição por cobertura, idempotência, substituição e cascata.
 *   PRECIOSAS_PG_TEST_DB=<banco> DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 order-checkout
 */
const dbName = process.env.PRECIOSAS_PG_TEST_DB
const d = dbName ? describe : describe.skip

const CENTRO = { lat: -23.55, lng: -46.63 }
const PERTO = { lat: CENTRO.lat + 0.05, lng: CENTRO.lng } // ~5,6 km
const MEDIO = { lat: CENTRO.lat + 0.12, lng: CENTRO.lng } // ~13,3 km

d('checkout do pedido com itens (Postgres real)', () => {
  let ds: DataSource
  let repo: OrderTypeOrmRepository

  type Line = {
    productModelId: UUID
    quantity: number
    unitPrice?: string
    basePrice?: string
    promotionId?: UUID | null
    promotionTargetId?: UUID | null
  }
  const cmd = (
    customerId: UUID,
    lines: Line[],
    over: Partial<RouteOrderCommand> = {}
  ): RouteOrderCommand => ({
    customerId,
    lines: lines.map((l) => ({ unitPrice: '10.00', ...l })),
    customerCoords: CENTRO,
    radiusKm: 30,
    tieBandKm: 1,
    idempotencyWindowMs: 10 * 60_000,
    ...over
  })

  const novoModelo = async (): Promise<UUID> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, $2, $3, 10, 'x', $4)`,
      [id, `Peça ${id.slice(0, 6)}`, randomUUID(), `peca-${id}`]
    )
    return id
  }
  const novaCliente = async (): Promise<UUID> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1, 'Cliente Teste', '11987654321')`,
      [id]
    )
    return id
  }
  const novaRevendedora = async (
    coords: { lat: number; lng: number },
    phone = '11912345678'
  ): Promise<UUID> => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status,
                          orders_opt_in, lat, lng)
       VALUES ($1, 'Rev', 'Teste', $2, $3, 'x', 'RESELLER', 'Rua', 'ACTIVE', true, $4, $5)`,
      [id, phone, `${id}@teste.local`, coords.lat, coords.lng]
    )
    return id
  }
  /** `n` peças ASSIGNED do modelo no inventário da revendedora. */
  const pecas = async (modelId: UUID, resellerId: UUID, n: number) => {
    await ds.query(
      `INSERT INTO inventories (reseller_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [resellerId]
    )
    for (let i = 0; i < n; i++) {
      const id = randomUUID()
      await ds.query(
        `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
         VALUES ($1, $2, $3, $4, 5, 10, 'ASSIGNED')`,
        [id, `SN-${id}`, modelId, randomUUID()]
      )
      await ds.query(
        `INSERT INTO inventory_products (reseller_id, product_id) VALUES ($1, $2)`,
        [resellerId, id]
      )
    }
  }
  const statusOf = async (orderId: string) =>
    (await ds.query(`SELECT status FROM orders WHERE id = $1`, [orderId]))[0]
      .status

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

  it('pedido com 2 modelos grava 2 itens com preço do servidor', async () => {
    const [a, b] = [await novoModelo(), await novoModelo()]
    const cliente = await novaCliente()
    const r = await repo.routeAndCreate(
      cmd(cliente, [
        { productModelId: a, quantity: 2, unitPrice: '25.50' },
        { productModelId: b, quantity: 1, unitPrice: '10.00' }
      ])
    )
    const rows = await ds.query(
      `SELECT product_model_id, quantity, unit_price, availability, retired_quantity
         FROM order_items WHERE order_id = $1 ORDER BY quantity DESC`,
      [r.order.id]
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      product_model_id: a,
      quantity: 2,
      unit_price: '25.50',
      availability: 'UNKNOWN',
      retired_quantity: 0
    })
    expect(rows[1]).toMatchObject({ product_model_id: b, unit_price: '10.00' })
    expect(r.order.items.map((i) => i.unitPrice).sort()).toEqual([
      '10.00',
      '25.50'
    ])
    const [{ migrated }] = await ds.query(
      `SELECT migrated FROM orders WHERE id = $1`,
      [r.order.id]
    )
    expect(migrated).toBe(false)
  })

  it('atribui à revendedora com mais unidades do carrinho; empate pela mais próxima', async () => {
    const [a, b] = [await novoModelo(), await novoModelo()]
    // perto: só 1 unidade de A; médio: 2 de A (pedido 2) + 1 de B = cobertura 3
    const perto = await novaRevendedora(PERTO)
    await pecas(a, perto, 1)
    const medio = await novaRevendedora(MEDIO)
    await pecas(a, medio, 5) // 5 peças, mas só 2 contam (min com o pedido)
    await pecas(b, medio, 1)
    const cart = [
      { productModelId: a, quantity: 2 },
      { productModelId: b, quantity: 1 }
    ]
    const r = await repo.routeAndCreate(cmd(await novaCliente(), cart))
    expect(r.order.resellerId).toBe(medio)

    // empate de cobertura (3 e 3): vence a mais próxima
    const perto2 = await novaRevendedora(PERTO)
    await pecas(a, perto2, 2)
    await pecas(b, perto2, 1)
    const r2 = await repo.routeAndCreate(cmd(await novaCliente(), cart))
    expect(r2.order.resellerId).toBe(perto2)
  })

  it('ninguém cobre nada, cliente sem coordenadas ou telefone inválido vai para a administração', async () => {
    const m = await novoModelo()
    const outroModelo = await novoModelo()
    const semCobertura = await novaRevendedora(PERTO)
    await pecas(outroModelo, semCobertura, 3)
    const r1 = await repo.routeAndCreate(
      cmd(await novaCliente(), [{ productModelId: m, quantity: 1 }])
    )
    expect(r1.order.resellerId).toBeNull()

    const comEstoque = await novaRevendedora(PERTO)
    await pecas(m, comEstoque, 1)
    const r2 = await repo.routeAndCreate(
      cmd(await novaCliente(), [{ productModelId: m, quantity: 1 }], {
        customerCoords: null
      })
    )
    expect(r2.order.resellerId).toBeNull()

    const m2 = await novoModelo()
    const telefoneRuim = await novaRevendedora(PERTO, '123')
    await pecas(m2, telefoneRuim, 1)
    const r3 = await repo.routeAndCreate(
      cmd(await novaCliente(), [{ productModelId: m2, quantity: 1 }])
    )
    expect(r3.order.resellerId).toBeNull()
  })

  it('reenvio idêntico em 10 minutos devolve o mesmo pedido (duas requisições simultâneas criam um só)', async () => {
    const [a, b] = [await novoModelo(), await novoModelo()]
    const cliente = await novaCliente()
    const lines = [
      { productModelId: a, quantity: 1 },
      { productModelId: b, quantity: 3 }
    ]
    const [x, y] = await Promise.all([
      repo.routeAndCreate(cmd(cliente, lines)),
      // mesma cesta em outra ordem: a chave não depende dela
      repo.routeAndCreate(cmd(cliente, [...lines].reverse()))
    ])
    expect(x.order.id).toBe(y.order.id)
    expect([x.reused, y.reused].sort()).toEqual([false, true])
    const [{ n }] = await ds.query(
      `SELECT COUNT(*) AS n FROM orders WHERE customer_id = $1`,
      [cliente]
    )
    expect(Number(n)).toBe(1)
    const again = await repo.routeAndCreate(cmd(cliente, lines))
    expect(again.reused).toBe(true)
    expect(again.order.items).toHaveLength(2)
  })

  it('carrinho alterado cria pedido novo e expira o NOVO anterior sem wa_opened_at, mas não expira o que já teve wa-opened', async () => {
    const [a, b, c] = [
      await novoModelo(),
      await novoModelo(),
      await novoModelo()
    ]
    const cliente = await novaCliente()
    const first = await repo.routeAndCreate(
      cmd(cliente, [{ productModelId: a, quantity: 1 }])
    )
    const second = await repo.routeAndCreate(
      cmd(cliente, [{ productModelId: a, quantity: 2 }])
    )
    expect(second.reused).toBe(false)
    expect(second.order.id).not.toBe(first.order.id)
    expect(await statusOf(first.order.id)).toBe(OrderStatus.EXPIRED)
    expect(await statusOf(second.order.id)).toBe(OrderStatus.NEW)

    // o que já teve wa-opened fica
    await repo.markWaOpened(second.order.code, cliente, new Date())
    const third = await repo.routeAndCreate(
      cmd(cliente, [{ productModelId: b, quantity: 1 }])
    )
    expect(await statusOf(second.order.id)).toBe(OrderStatus.NEW)
    expect(await statusOf(third.order.id)).toBe(OrderStatus.NEW)

    // outro cliente não é afetado
    const outra = await novaCliente()
    const alheio = await repo.routeAndCreate(
      cmd(outra, [{ productModelId: c, quantity: 1 }])
    )
    await repo.routeAndCreate(
      cmd(cliente, [{ productModelId: c, quantity: 4 }])
    )
    expect(await statusOf(alheio.order.id)).toBe(OrderStatus.NEW)
    // voltar ao carrinho expirado cria pedido novo (o expirado não é reaproveitado)
    const back = await repo.routeAndCreate(
      cmd(cliente, [{ productModelId: a, quantity: 1 }])
    )
    expect(back.reused).toBe(false)
    expect(back.order.id).not.toBe(first.order.id)
  })

  const novaPromocao = async (
    modelId: UUID
  ): Promise<{ promotionId: UUID; targetId: UUID }> => {
    const promotionId = randomUUID()
    const targetId = randomUUID()
    const admin = await novaRevendedora(CENTRO)
    await ds.query(
      `INSERT INTO promotions (id, name, kind, starts_at, ends_at, created_by)
       VALUES ($1, 'Semana do Brinco', 'FIXED_PRICE', now() - interval '1 day', now() + interval '1 day', $2)`,
      [promotionId, admin]
    )
    await ds.query(
      `INSERT INTO promotion_targets (id, promotion_id, product_model_id, value, unit_limit)
       VALUES ($1, $2, $3, 6.00, 5)`,
      [targetId, promotionId, modelId]
    )
    return { promotionId, targetId }
  }

  it('item com promoção grava unit_price promocional, base_price, promotion_id e promotion_target_id; dois itens do mesmo modelo convivem', async () => {
    const a = await novoModelo()
    const cliente = await novaCliente()
    const { promotionId, targetId } = await novaPromocao(a)
    const r = await repo.routeAndCreate(
      cmd(cliente, [
        {
          productModelId: a,
          quantity: 2,
          unitPrice: '6.00',
          basePrice: '10.00',
          promotionId,
          promotionTargetId: targetId
        },
        {
          productModelId: a,
          quantity: 3,
          unitPrice: '10.00',
          basePrice: '10.00'
        }
      ])
    )
    const rows = await ds.query(
      `SELECT quantity, unit_price, base_price, promotion_id, promotion_target_id
         FROM order_items WHERE order_id = $1 ORDER BY quantity`,
      [r.order.id]
    )
    expect(rows).toEqual([
      {
        quantity: 2,
        unit_price: '6.00',
        base_price: '10.00',
        promotion_id: promotionId,
        promotion_target_id: targetId
      },
      {
        quantity: 3,
        unit_price: '10.00',
        base_price: '10.00',
        promotion_id: null,
        promotion_target_id: null
      }
    ])
    const promo = r.order.items.find((i) => i.promotionId)
    expect(promo).toMatchObject({
      basePrice: '10.00',
      promotionId,
      promotionTargetId: targetId
    })
    // sem base informado (legado): base_price = unit_price, sem promoção
    const legado = await repo.routeAndCreate(
      cmd(await novaCliente(), [
        { productModelId: a, quantity: 1, unitPrice: '25.50' }
      ])
    )
    expect(legado.order.items[0]).toMatchObject({
      basePrice: '25.50',
      promotionId: null,
      promotionTargetId: null
    })
  })

  it('reenvio idêntico com promoção reaproveita o pedido; mudar a promoção cria pedido novo', async () => {
    const a = await novoModelo()
    const cliente = await novaCliente()
    const p1 = await novaPromocao(a)
    const p2 = await novaPromocao(a)
    const linhas = (p: { promotionId: UUID; targetId: UUID }): Line[] => [
      {
        productModelId: a,
        quantity: 2,
        unitPrice: '6.00',
        basePrice: '10.00',
        promotionId: p.promotionId,
        promotionTargetId: p.targetId
      }
    ]
    const first = await repo.routeAndCreate(cmd(cliente, linhas(p1)))
    const again = await repo.routeAndCreate(cmd(cliente, linhas(p1)))
    expect(again.reused).toBe(true)
    expect(again.order.id).toBe(first.order.id)
    const changed = await repo.routeAndCreate(cmd(cliente, linhas(p2)))
    expect(changed.reused).toBe(false)
    expect(changed.order.id).not.toBe(first.order.id)
    expect(await statusOf(first.order.id)).toBe(OrderStatus.EXPIRED)
  })

  it('findDetail traz o nome da promoção do item', async () => {
    const a = await novoModelo()
    const cliente = await novaCliente()
    const { promotionId, targetId } = await novaPromocao(a)
    const r = await repo.routeAndCreate(
      cmd(cliente, [
        {
          productModelId: a,
          quantity: 1,
          unitPrice: '6.00',
          basePrice: '10.00',
          promotionId,
          promotionTargetId: targetId
        }
      ])
    )
    const detail = await repo.findDetail(r.order.id)
    expect(detail?.promotionNames).toEqual({
      [promotionId]: 'Semana do Brinco'
    })
  })

  it('apagar o pedido apaga os itens', async () => {
    const m = await novoModelo()
    const r = await repo.routeAndCreate(
      cmd(await novaCliente(), [{ productModelId: m, quantity: 2 }])
    )
    const count = async () =>
      Number(
        (
          await ds.query(
            `SELECT COUNT(*) AS n FROM order_items WHERE order_id = $1`,
            [r.order.id]
          )
        )[0].n
      )
    expect(await count()).toBe(1)
    await ds.query(`DELETE FROM orders WHERE id = $1`, [r.order.id])
    expect(await count()).toBe(0)
  })

  it('findModelsBySlugs devolve só os slugs que existem', async () => {
    const m = await novoModelo()
    const [{ slug }] = await ds.query(
      `SELECT slug FROM product_models WHERE id = $1`,
      [m]
    )
    const out = await repo.findModelsBySlugs([slug, 'nao-existe-mesmo'])
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ slug, modelId: m })
  })
})
