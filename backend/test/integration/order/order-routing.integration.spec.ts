import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { OrderAssignedBy } from '@/modules/order/domain/enums/order-assigned-by.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { RouteOrderCommand } from '@/modules/order/domain/repositories/order.repository'
import { OrderTypeOrmRepository } from '@/shared/infra/persistence/typeorm/order/order.typeorm.repository'

/**
 * Roteamento de pedidos contra um Postgres REAL já migrado (Haversine em SQL,
 * caixa envolvente, travas, idempotência, retenção). Ative com:
 *   PRECIOSAS_PG_TEST_DB=preciosas_t28 [DB_HOST/DB_PORT/DB_USER/DB_PASSWORD] npm --prefix backend test -- --maxWorkers=1 order-routing
 * (em série: o spec de customers da 2.3 apaga a tabela inteira de clientes)
 * Sem a variável, a suíte é ignorada (CI sem Postgres).
 */
const dbName = process.env.PRECIOSAS_PG_TEST_DB
const d = dbName ? describe : describe.skip

// Centro de teste (grosseiro, sintético) e deslocamentos em graus
const CENTRO = { lat: -23.55, lng: -46.63 }
const PERTO = { lat: CENTRO.lat + 0.05, lng: CENTRO.lng } // ~5,6 km
const UM_POUCO_MAIS = { lat: CENTRO.lat + 0.055, lng: CENTRO.lng } // ~6,1 km
const MEDIO = { lat: CENTRO.lat + 0.12, lng: CENTRO.lng } // ~13,3 km
// dentro da caixa envolvente de 30 km, mas a ~37 km de distância real
const CANTO_DA_CAIXA = { lat: CENTRO.lat + 0.25, lng: CENTRO.lng + 0.25 }

d('roteamento de orders (Postgres real)', () => {
  let ds: DataSource
  let repo: OrderTypeOrmRepository

  const cmd = (
    customerId: UUID,
    productModelId: UUID,
    over: Partial<RouteOrderCommand> = {}
  ): RouteOrderCommand => ({
    customerId,
    lines: [{ productModelId, quantity: 1, unitPrice: '10.00' }],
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

  interface UserOpts {
    coords?: { lat: number; lng: number } | null
    role?: string
    status?: string
    optIn?: boolean
    lastOrderAt?: Date | null
    phone?: string
    id?: UUID
  }
  const novaRevendedora = async (o: UserOpts = {}): Promise<UUID> => {
    const id = o.id ?? randomUUID()
    const coords = o.coords === undefined ? PERTO : o.coords
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status,
                          orders_opt_in, lat, lng, last_order_at)
       VALUES ($1, 'Rev', 'Teste', $2, $3, 'x', $4, 'Rua', $5, $6, $7, $8, $9)`,
      [
        id,
        o.phone ?? '11912345678',
        `${id}@teste.local`,
        o.role ?? 'RESELLER',
        o.status ?? 'ACTIVE',
        o.optIn ?? true,
        coords?.lat ?? null,
        coords?.lng ?? null,
        o.lastOrderAt ?? null
      ]
    )
    return id
  }

  /** Peça do modelo no estoque (dona = `resellerId`, ou estoque central se null). */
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

  const comEstoque = async (modelId: UUID, o: UserOpts = {}) => {
    const id = await novaRevendedora(o)
    await peca(modelId, 'ASSIGNED', id)
    return id
  }

  const lastOrderAt = async (id: UUID): Promise<Date | null> =>
    (await ds.query(`SELECT last_order_at FROM users WHERE id = $1`, [id]))[0]
      .last_order_at

  const contaOrders = async (customerId: UUID): Promise<number> =>
    Number(
      (
        await ds.query(
          `SELECT COUNT(*) AS n FROM orders WHERE customer_id = $1`,
          [customerId]
        )
      )[0].n
    )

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

  describe('quem é candidata', () => {
    it('ninguém no raio: administração (reseller nulo, FALLBACK_ADMIN)', async () => {
      const modelo = await novoModelo()
      const cliente = await novaCliente()
      const longe = await comEstoque(modelo, { coords: CANTO_DA_CAIXA })
      const r = await repo.routeAndCreate(cmd(cliente, modelo))
      expect(r.reused).toBe(false)
      expect(r.order.resellerId).toBeNull()
      expect(r.order.assignedBy).toBe(OrderAssignedBy.FALLBACK_ADMIN)
      expect(r.order.distanceKm).toBeNull()
      expect(r.resellerPhone).toBeNull()
      expect(await lastOrderAt(longe)).toBeNull()
    })

    it('a caixa envolvente é só pré-filtro: o canto da caixa (~37 km) fica fora de 30 km e dentro de 40 km', async () => {
      const modelo = await novoModelo()
      const rev = await comEstoque(modelo, { coords: CANTO_DA_CAIXA })
      const fora = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      expect(fora.order.resellerId).toBeNull()
      const dentro = await repo.routeAndCreate(
        cmd(await novaCliente(), modelo, { radiusKm: 40 })
      )
      expect(dentro.order.resellerId).toBe(rev)
      expect(dentro.order.distanceKm).toBeGreaterThan(36)
      expect(dentro.order.distanceKm).toBeLessThan(39)
    })

    it('a mais próxima ganha, com distância e telefone gravados', async () => {
      const modelo = await novoModelo()
      const cliente = await novaCliente()
      await comEstoque(modelo, { coords: MEDIO })
      const perto = await comEstoque(modelo, {
        coords: PERTO,
        phone: '(21) 98888-7777'
      })
      const r = await repo.routeAndCreate(cmd(cliente, modelo))
      expect(r.order.resellerId).toBe(perto)
      expect(r.order.assignedBy).toBe(OrderAssignedBy.NEAREST)
      expect(r.order.distanceKm).toBeCloseTo(5.56, 1)
      expect(r.resellerPhone).toBe('(21) 98888-7777')
      expect(await lastOrderAt(perto)).not.toBeNull()
    })

    it('fica de fora: inativa, sem opt-in, sem coordenadas, outro papel', async () => {
      const modelo = await novoModelo()
      await comEstoque(modelo, { status: 'DISABLED' })
      await comEstoque(modelo, { status: 'PENDING' })
      await comEstoque(modelo, { optIn: false })
      await comEstoque(modelo, { coords: null })
      await comEstoque(modelo, { role: 'ASSISTANT' })
      await comEstoque(modelo, { role: 'ADMIN' })
      const r = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      expect(r.order.resellerId).toBeNull()
      expect(r.order.assignedBy).toBe(OrderAssignedBy.FALLBACK_ADMIN)
    })

    it('fica de fora: só estoque central, peça vendida ou estoque de outra dona', async () => {
      const modelo = await novoModelo()
      const outroModelo = await novoModelo()
      // peça IN_STOCK no estoque central (sem dona) e na carteira de ninguém
      await peca(modelo, 'IN_STOCK', null)
      // revendedora com a peça já vendida
      const vendida = await novaRevendedora()
      await peca(modelo, 'SOLD', vendida)
      // revendedora com peça de OUTRO modelo
      const outro = await novaRevendedora()
      await peca(outroModelo, 'ASSIGNED', outro)
      // revendedora sem nenhuma peça
      await novaRevendedora()
      // peça ASSIGNED, mas a dona é outra revendedora (fora do raio)
      const dona = await novaRevendedora({ coords: CANTO_DA_CAIXA })
      await peca(modelo, 'ASSIGNED', dona)
      const perto = await novaRevendedora() // perto, mas sem a peça
      const r = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      expect(r.order.resellerId).toBeNull()
      expect(await lastOrderAt(perto)).toBeNull()
    })

    it('cliente sem coordenadas (sem CEP): administração mesmo com revendedora ao lado', async () => {
      const modelo = await novoModelo()
      const rev = await comEstoque(modelo)
      const r = await repo.routeAndCreate(
        cmd(await novaCliente(), modelo, { customerCoords: null })
      )
      expect(r.order.resellerId).toBeNull()
      expect(r.order.assignedBy).toBe(OrderAssignedBy.FALLBACK_ADMIN)
      expect(await lastOrderAt(rev)).toBeNull()
    })

    it('revendedora escolhida com telefone inválido: cai na administração, sem mover last_order_at', async () => {
      const modelo = await novoModelo()
      const rev = await comEstoque(modelo, { phone: '123' })
      const r = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      expect(r.order.resellerId).toBeNull()
      expect(await lastOrderAt(rev)).toBeNull()
    })
  })

  describe('empate dentro da faixa', () => {
    it('menor last_order_at vence (recebeu há mais tempo)', async () => {
      const modelo = await novoModelo()
      await comEstoque(modelo, {
        coords: PERTO,
        lastOrderAt: new Date('2026-12-01T10:00:00')
      })
      const antiga = await comEstoque(modelo, {
        coords: UM_POUCO_MAIS,
        lastOrderAt: new Date('2026-11-01T10:00:00')
      })
      const r = await repo.routeAndCreate(
        cmd(await novaCliente(), modelo, { tieBandKm: 1 })
      )
      expect(r.order.resellerId).toBe(antiga)
      expect(r.order.assignedBy).toBe(OrderAssignedBy.ROUND_ROBIN)
    })

    it('last_order_at NULL vem primeiro', async () => {
      const modelo = await novoModelo()
      await comEstoque(modelo, {
        coords: PERTO,
        lastOrderAt: new Date('2020-01-01T10:00:00')
      })
      const nunca = await comEstoque(modelo, {
        coords: UM_POUCO_MAIS,
        lastOrderAt: null
      })
      const r = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      expect(r.order.resellerId).toBe(nunca)
    })

    it('persistindo o empate, o menor id', async () => {
      const modelo = await novoModelo()
      // ids aleatórios (o banco persiste entre execuções): menor e maior
      const [idMenor, idMaior] = [randomUUID(), randomUUID()].sort()
      await comEstoque(modelo, { id: idMaior })
      const menor = await comEstoque(modelo, { id: idMenor })
      const r = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      expect(r.order.resellerId).toBe(menor)
    })

    it('além da faixa a mais próxima ganha, mesmo que tenha recebido há pouco', async () => {
      const modelo = await novoModelo()
      const perto = await comEstoque(modelo, {
        coords: PERTO,
        lastOrderAt: new Date('2026-12-05T09:00:00')
      })
      await comEstoque(modelo, { coords: MEDIO, lastOrderAt: null })
      const r = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      expect(r.order.resellerId).toBe(perto)
      expect(r.order.assignedBy).toBe(OrderAssignedBy.NEAREST)
    })

    it('rodízio: dois pedidos seguidos empatados vão para revendedoras diferentes', async () => {
      const modelo = await novoModelo()
      const a = await comEstoque(modelo, { coords: PERTO })
      const b = await comEstoque(modelo, { coords: UM_POUCO_MAIS })
      const r1 = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      const r2 = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      expect(new Set([r1.order.resellerId, r2.order.resellerId])).toEqual(
        new Set([a, b])
      )
    })
  })

  describe('idempotência (10 min)', () => {
    it('mesma peça duas vezes: mesmo order, sem criar outro e sem mover last_order_at', async () => {
      const modelo = await novoModelo()
      const cliente = await novaCliente()
      const rev = await comEstoque(modelo)
      const a = await repo.routeAndCreate(cmd(cliente, modelo))
      const marca = await lastOrderAt(rev)
      await new Promise((r) => setTimeout(r, 20))
      const b = await repo.routeAndCreate(cmd(cliente, modelo))
      expect(a.reused).toBe(false)
      expect(b.reused).toBe(true)
      expect(b.order.id).toBe(a.order.id)
      expect(b.order.code).toBe(a.order.code)
      expect(b.resellerPhone).toBe(a.resellerPhone)
      expect(await contaOrders(cliente)).toBe(1)
      expect(await lastOrderAt(rev)).toEqual(marca)
    })

    it('cliente diferente ou modelo diferente não reaproveita', async () => {
      const modelo = await novoModelo()
      const outroModelo = await novoModelo()
      const cliente = await novaCliente()
      await comEstoque(modelo)
      await comEstoque(outroModelo)
      const a = await repo.routeAndCreate(cmd(cliente, modelo))
      const b = await repo.routeAndCreate(cmd(cliente, outroModelo))
      const c = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
      expect(new Set([a.order.id, b.order.id, c.order.id]).size).toBe(3)
    })

    it('order de mais de 10 minutos não conta: cria outro', async () => {
      const modelo = await novoModelo()
      const cliente = await novaCliente()
      await comEstoque(modelo)
      const a = await repo.routeAndCreate(cmd(cliente, modelo))
      await ds.query(`UPDATE orders SET created_at = $2 WHERE id = $1`, [
        a.order.id,
        new Date(Date.now() - 11 * 60_000)
      ])
      const b = await repo.routeAndCreate(cmd(cliente, modelo))
      expect(b.reused).toBe(false)
      expect(b.order.id).not.toBe(a.order.id)
      expect(await contaOrders(cliente)).toBe(2)
    })

    it('dois POST simultâneos da mesma cliente e peça geram um pedido só', async () => {
      const modelo = await novoModelo()
      const cliente = await novaCliente()
      await comEstoque(modelo)
      const [a, b] = await Promise.all([
        repo.routeAndCreate(cmd(cliente, modelo)),
        repo.routeAndCreate(cmd(cliente, modelo))
      ])
      expect(a.order.id).toBe(b.order.id)
      expect(await contaOrders(cliente)).toBe(1)
    })
  })

  describe('corrida', () => {
    it('clientes diferentes, mesma revendedora, ao mesmo tempo: last_order_at coerente e sem deadlock', async () => {
      const modelo = await novoModelo()
      const rev = await comEstoque(modelo)
      const clientes = await Promise.all(
        Array.from({ length: 8 }, () => novaCliente())
      )
      const resultados = await Promise.all(
        clientes.map((c) => repo.routeAndCreate(cmd(c, modelo)))
      )
      expect(resultados.every((r) => r.order.resellerId === rev)).toBe(true)
      const rows = await ds.query(
        `SELECT MAX(created_at) AS ultimo, COUNT(*) AS n FROM orders
         WHERE id IN (SELECT order_id FROM order_items WHERE product_model_id = $1)`,
        [modelo]
      )
      expect(Number(rows[0].n)).toBe(8)
      // a marca da revendedora é a do último pedido gravado (nunca uma anterior)
      expect(await lastOrderAt(rev)).toEqual(rows[0].ultimo)
    })

    it('códigos são únicos entre orders simultâneos', async () => {
      const modelo = await novoModelo()
      await comEstoque(modelo)
      const clientes = await Promise.all(
        Array.from({ length: 6 }, () => novaCliente())
      )
      const rs = await Promise.all(
        clientes.map((c) => repo.routeAndCreate(cmd(c, modelo)))
      )
      expect(new Set(rs.map((r) => r.order.code)).size).toBe(6)
      rs.forEach((r) => expect(r.order.code).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/))
    })
  })

  describe('status e consultas', () => {
    it('transition só vale a partir do status esperado e grava contacted_at uma vez', async () => {
      const modelo = await novoModelo()
      await comEstoque(modelo)
      const { order } = await repo.routeAndCreate(
        cmd(await novaCliente(), modelo)
      )
      const t1 = new Date()
      const contatada = await repo.transition(
        order.id,
        OrderStatus.NEW,
        OrderStatus.CONTACTED,
        t1
      )
      expect(contatada?.status).toBe(OrderStatus.CONTACTED)
      expect(contatada?.contactedAt).toEqual(t1)
      // perdeu a corrida: já não está em NEW
      expect(
        await repo.transition(
          order.id,
          OrderStatus.NEW,
          OrderStatus.CONTACTED,
          new Date()
        )
      ).toBeNull()
      const vendida = await repo.transition(
        order.id,
        OrderStatus.CONTACTED,
        OrderStatus.CONFIRMED,
        new Date()
      )
      expect(vendida?.status).toBe(OrderStatus.CONFIRMED)
      expect(vendida?.contactedAt).toEqual(t1)
    })

    it('markWaOpened marca uma vez e só para a dona do pedido', async () => {
      const modelo = await novoModelo()
      await comEstoque(modelo)
      const cliente = await novaCliente()
      const { order } = await repo.routeAndCreate(cmd(cliente, modelo))
      const t1 = new Date('2026-12-05T10:00:00')
      expect(await repo.markWaOpened(order.code, await novaCliente(), t1)).toBe(
        false
      )
      expect(await repo.markWaOpened(order.code, cliente, t1)).toBe(true)
      expect(
        await repo.markWaOpened(
          order.code,
          cliente,
          new Date('2026-12-05T11:00:00')
        )
      ).toBe(true)
      const salvo = await repo.findById(order.id)
      expect(salvo?.waOpenedAt).toEqual(t1)
    })

    it('pageForReseller: só os da revendedora, mais novos primeiro, com cliente e peça', async () => {
      const modelo = await novoModelo()
      const rev = await comEstoque(modelo)
      const outra = await comEstoque(modelo, { coords: MEDIO })
      const c1 = await novaCliente()
      const c2 = await novaCliente()
      const a = await repo.routeAndCreate(cmd(c1, modelo))
      await new Promise((r) => setTimeout(r, 15))
      const b = await repo.routeAndCreate(cmd(c2, modelo))
      const minha = await repo.pageForReseller(rev, 1, 10)
      const dela = [a, b].filter((x) => x.order.resellerId === rev)
      expect(minha.total).toBe(dela.length)
      for (const item of minha.items) {
        expect(item.customerName).toBe('Cliente Teste')
        expect(item.productName).toMatch(/^Peça /)
      }
      const daOutra = await repo.pageForReseller(outra, 1, 10)
      const ids = [...minha.items, ...daOutra.items].map((i) => i.id)
      expect(new Set(ids).size).toBe(ids.length)
    })

    it('pageForAdmin: filtros por status, revendedora e período; cliente com e-mail e cpfMask', async () => {
      const modelo = await novoModelo()
      const rev = await comEstoque(modelo)
      const cliente = await novaCliente()
      await ds.query(
        `UPDATE customers SET email = $2, cpf_mask = '***.***.***-25' WHERE id = $1`,
        [cliente, `${cliente}@teste.local`]
      )
      const { order } = await repo.routeAndCreate(cmd(cliente, modelo))
      const base = { page: 1, limit: 50 }
      const todos = await repo.pageForAdmin({ ...base, resellerId: rev })
      const item = todos.items.find((i) => i.id === order.id)
      expect(item?.customerEmail).toBe(`${cliente}@teste.local`)
      expect(item?.customerCpfMask).toBe('***.***.***-25')
      expect(item?.assignedTo).toBe('RESELLER')
      expect(
        (
          await repo.pageForAdmin({
            ...base,
            resellerId: rev,
            status: OrderStatus.CONFIRMED
          })
        ).total
      ).toBe(0)
      expect(
        (
          await repo.pageForAdmin({
            ...base,
            resellerId: rev,
            start: new Date(Date.now() - 60_000),
            end: new Date(Date.now() + 60_000)
          })
        ).total
      ).toBe(1)
      expect(
        (
          await repo.pageForAdmin({
            ...base,
            resellerId: rev,
            end: new Date(Date.now() - 3_600_000)
          })
        ).total
      ).toBe(0)
    })
  })

  describe('filtros da 2.10b', () => {
    const novaClienteNome = async (nome: string): Promise<UUID> => {
      const id = randomUUID()
      await ds.query(
        `INSERT INTO customers (id, name, phone) VALUES ($1, $2, '11987654321')`,
        [id, nome]
      )
      return id
    }

    it('pageForReseller: filtra por status no banco, com total coerente', async () => {
      const modelo = await novoModelo()
      const rev = await comEstoque(modelo)
      const ids: string[] = []
      for (let i = 0; i < 3; i++) {
        const r = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
        ids.push(r.order.id)
      }
      await ds.query(`UPDATE orders SET status = 'CONFIRMED' WHERE id = $1`, [
        ids[0]
      ])
      const sold = await repo.pageForReseller(rev, 1, 10, OrderStatus.CONFIRMED)
      expect(sold.total).toBe(1)
      expect(sold.items.map((i) => i.id)).toEqual([ids[0]])
      const novos = await repo.pageForReseller(rev, 1, 10, OrderStatus.NEW)
      expect(novos.total).toBe(2)
      const todos = await repo.pageForReseller(rev, 1, 10)
      expect(todos.total).toBe(3)
      // paginação junto com o filtro (LIMIT/OFFSET depois do $2)
      const p2 = await repo.pageForReseller(rev, 2, 1, OrderStatus.NEW)
      expect(p2.items).toHaveLength(1)
      expect(p2.total).toBe(2)
    })

    it('pageForAdmin: expõe assignedBy e distanceKm (número) e nulo na administração', async () => {
      const modelo = await novoModelo()
      const rev = await comEstoque(modelo)
      const c1 = await novaCliente()
      const { order } = await repo.routeAndCreate(cmd(c1, modelo))
      const page = await repo.pageForAdmin({
        page: 1,
        limit: 10,
        resellerId: rev
      })
      const item = page.items.find((i) => i.id === order.id)
      expect(item?.assignedBy).toBe(OrderAssignedBy.NEAREST)
      expect(typeof item?.distanceKm).toBe('number')
      expect(item?.distanceKm).toBeGreaterThan(5)
      expect(item?.distanceKm).toBeLessThan(6.5)

      const semRev = await novoModelo()
      const r2 = await repo.routeAndCreate(cmd(await novaCliente(), semRev))
      const adm = await repo.pageForAdmin({ page: 1, limit: 100 })
      const doAdmin = adm.items.find((i) => i.id === r2.order.id)
      expect(doAdmin?.assignedTo).toBe('ADMIN')
      expect(doAdmin?.assignedBy).toBe(OrderAssignedBy.FALLBACK_ADMIN)
      expect(doAdmin?.distanceKm).toBeNull()
    })

    it('pageForAdmin: busca por código, peça ou cliente (sem diferenciar maiúsculas)', async () => {
      const modelo = await novoModelo()
      await comEstoque(modelo)
      const cli = await novaClienteNome('Zuleica Busca Única')
      const { order } = await repo.routeAndCreate(cmd(cli, modelo))
      const base = { page: 1, limit: 50 }
      const por = async (search: string) =>
        (await repo.pageForAdmin({ ...base, search })).items.map((i) => i.id)
      expect(await por('zuleica busca')).toContain(order.id)
      expect(await por(order.code.toLowerCase())).toEqual([order.id])
      const peca = (
        await ds.query(`SELECT name FROM product_models WHERE id = $1`, [
          modelo
        ])
      )[0].name as string
      expect(await por(peca.toUpperCase())).toContain(order.id)
      expect(await por('naoexisteesseTexto123')).toEqual([])
      // total acompanha a busca
      const r = await repo.pageForAdmin({ ...base, search: order.code })
      expect(r.total).toBe(1)
    })

    it('pageForAdmin: % e _ são literais; injeção vira texto', async () => {
      const modelo = await novoModelo()
      await comEstoque(modelo)
      const a = await repo.routeAndCreate(
        cmd(await novaClienteNome('Cinquenta 50% Off'), modelo)
      )
      const b = await repo.routeAndCreate(
        cmd(await novaClienteNome('Cinquenta 50X Off'), modelo)
      )
      const base = { page: 1, limit: 50 }
      const ids = async (search: string) =>
        (await repo.pageForAdmin({ ...base, search })).items.map((i) => i.id)
      const pct = await ids('50% Off')
      expect(pct).toContain(a.order.id)
      expect(pct).not.toContain(b.order.id)
      // '%' sozinho NÃO casa tudo: só quem tem o caractere
      const soPct = await ids('%')
      expect(soPct).toContain(a.order.id)
      expect(soPct).not.toContain(b.order.id)
      const under = await ids('_')
      expect(under).not.toContain(b.order.id)
      expect(await ids('\\')).toEqual([])
      expect(await ids("'; DROP TABLE orders; --")).toEqual([])
      expect(
        (await repo.pageForAdmin({ ...base, limit: 1 })).total
      ).toBeGreaterThan(0)
    })

    it('pageForAdmin: sort=status põe NEW antes dos demais; padrão é mais novos primeiro', async () => {
      const modelo = await novoModelo()
      const rev = await comEstoque(modelo)
      const ids: string[] = []
      for (let i = 0; i < 3; i++) {
        const r = await repo.routeAndCreate(cmd(await novaCliente(), modelo))
        ids.push(r.order.id)
        await new Promise((res) => setTimeout(res, 15))
      }
      // mais antigo vira CONFIRMED, o do meio fica NEW, o mais novo LOST
      await ds.query(`UPDATE orders SET status = 'CONFIRMED' WHERE id = $1`, [
        ids[0]
      ])
      await ds.query(`UPDATE orders SET status = 'LOST' WHERE id = $1`, [
        ids[2]
      ])
      const base = { page: 1, limit: 10, resellerId: rev }
      const padrao = await repo.pageForAdmin(base)
      expect(padrao.items.map((i) => i.id)).toEqual([ids[2], ids[1], ids[0]])
      const porStatus = await repo.pageForAdmin({ ...base, sort: 'status' })
      expect(porStatus.items.map((i) => i.id)).toEqual([ids[1], ids[0], ids[2]])
    })
  })

  describe('pedido pelo link da revendedora', () => {
    const link = (id: UUID, phone = '(21) 97777-6666') => ({
      catalogOwner: { id, phone }
    })
    const status = async (id: string) => (await repo.findById(id))?.status

    it('vai direto para a dona: CATALOG_LINK, sem distância, sem candidatas; opt-in e coordenadas não importam', async () => {
      const modelo = await novoModelo()
      const maisPerto = await comEstoque(modelo)
      const dona = await novaRevendedora({ optIn: false, coords: null })
      const r = await repo.routeAndCreate(
        cmd(await novaCliente(), modelo, {
          ...link(dona),
          customerCoords: null
        })
      )
      expect(r.order.resellerId).toBe(dona)
      expect(r.order.assignedBy).toBe(OrderAssignedBy.CATALOG_LINK)
      expect(r.order.distanceKm).toBeNull()
      expect(r.resellerPhone).toBe('(21) 97777-6666')
      expect(await lastOrderAt(maisPerto)).toBeNull()
    })

    it('pedido no link não altera last_order_at', async () => {
      const modelo = await novoModelo()
      const antes = new Date('2026-12-01T10:00:00')
      const dona = await comEstoque(modelo, { lastOrderAt: antes })
      await repo.routeAndCreate(cmd(await novaCliente(), modelo, link(dona)))
      expect(await lastOrderAt(dona)).toEqual(antes)
    })

    it('mesmo carrinho no geral e no link: dois pedidos; reenvio no link reaproveita', async () => {
      const modelo = await novoModelo()
      const cliente = await novaCliente()
      const dona = await comEstoque(modelo)
      const outra = await novaRevendedora()
      const geral = await repo.routeAndCreate(cmd(cliente, modelo))
      const a = await repo.routeAndCreate(cmd(cliente, modelo, link(dona)))
      const b = await repo.routeAndCreate(cmd(cliente, modelo, link(dona)))
      expect(a.reused).toBe(false)
      expect(a.order.id).not.toBe(geral.order.id)
      expect(b.reused).toBe(true)
      expect(b.order.id).toBe(a.order.id)
      expect(b.resellerPhone).toBe('11912345678')
      // o link de outra dona é outro canal
      const c = await repo.routeAndCreate(cmd(cliente, modelo, link(outra)))
      expect(c.reused).toBe(false)
      expect(c.order.resellerId).toBe(outra)
      expect(await contaOrders(cliente)).toBe(3)
    })

    it('pedido no link não expira o NEW do geral, e vice-versa', async () => {
      const [m1, m2, m3, m4] = [
        await novoModelo(),
        await novoModelo(),
        await novoModelo(),
        await novoModelo()
      ]
      const cliente = await novaCliente()
      const dona = await comEstoque(m1)
      const outra = await novaRevendedora()
      const geral = await repo.routeAndCreate(cmd(cliente, m1))
      const doLink = await repo.routeAndCreate(cmd(cliente, m2, link(dona)))
      const daOutra = await repo.routeAndCreate(cmd(cliente, m2, link(outra)))
      expect(await status(geral.order.id)).toBe(OrderStatus.NEW)
      expect(await status(doLink.order.id)).toBe(OrderStatus.NEW)

      const geral2 = await repo.routeAndCreate(cmd(cliente, m3))
      expect(await status(geral.order.id)).toBe(OrderStatus.EXPIRED)
      expect(await status(doLink.order.id)).toBe(OrderStatus.NEW)
      expect(await status(daOutra.order.id)).toBe(OrderStatus.NEW)

      // dentro do mesmo link o carrinho alterado continua expirando o anterior
      await repo.routeAndCreate(cmd(cliente, m4, link(dona)))
      expect(await status(doLink.order.id)).toBe(OrderStatus.EXPIRED)
      expect(await status(daOutra.order.id)).toBe(OrderStatus.NEW)
      expect(await status(geral2.order.id)).toBe(OrderStatus.NEW)
    })

    it('dois POST simultâneos no link geram um pedido só', async () => {
      const modelo = await novoModelo()
      const cliente = await novaCliente()
      const dona = await comEstoque(modelo)
      const [a, b] = await Promise.all([
        repo.routeAndCreate(cmd(cliente, modelo, link(dona))),
        repo.routeAndCreate(cmd(cliente, modelo, link(dona)))
      ])
      expect(a.order.id).toBe(b.order.id)
      expect(await contaOrders(cliente)).toBe(1)
    })
  })

  describe('retenção', () => {
    it('expira NEW com mais de 14 dias (só NEW) e apaga com mais de 24 meses', async () => {
      const modelo = await novoModelo()
      await comEstoque(modelo)
      const mk = async (idadeDias: number, status: string) => {
        const { order } = await repo.routeAndCreate(
          cmd(await novaCliente(), modelo)
        )
        await ds.query(
          `UPDATE orders SET status = $2, created_at = $3 WHERE id = $1`,
          [order.id, status, new Date(Date.now() - idadeDias * 86_400_000)]
        )
        return order.id
      }
      const velhaNew = await mk(15, 'NEW')
      const novaNew = await mk(13, 'NEW')
      const velhaContatada = await mk(40, 'CONTACTED')
      const antiga = await mk(800, 'CONFIRMED')

      const agora = new Date()
      const limite14 = new Date(agora.getTime() - 14 * 86_400_000)
      const limite24m = new Date(agora)
      limite24m.setMonth(limite24m.getMonth() - 24)

      const apagados = await repo.deleteOlderThan(limite24m)
      expect(apagados).toBeGreaterThanOrEqual(1)
      expect(await repo.findById(antiga)).toBeNull()

      const expirados = await repo.expireStale(limite14, agora)
      expect(expirados).toBeGreaterThanOrEqual(1)
      expect((await repo.findById(velhaNew))?.status).toBe(OrderStatus.EXPIRED)
      expect((await repo.findById(novaNew))?.status).toBe(OrderStatus.NEW)
      expect((await repo.findById(velhaContatada))?.status).toBe(
        OrderStatus.CONTACTED
      )
    })
  })
})
