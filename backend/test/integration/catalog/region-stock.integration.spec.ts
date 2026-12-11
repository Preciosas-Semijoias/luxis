import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Estoque na região contra Postgres REAL (mesma distância/raio do roteamento):
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 region-stock.integration
 */
const d = pgEnabled ? describe : describe.skip

const CENTRO = { lat: -23.55, lng: -46.63 }
const PERTO = { lat: CENTRO.lat + 0.05, lng: CENTRO.lng } // ~5,6 km
const MEDIO = { lat: CENTRO.lat + 0.12, lng: CENTRO.lng } // ~13,3 km
// dentro da caixa envolvente de 30 km, mas a ~37 km de distância real
const CANTO_DA_CAIXA = { lat: CENTRO.lat + 0.25, lng: CENTRO.lng + 0.25 }

d('CatalogTypeOrmQueryRepository.regionStock (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: CatalogTypeOrmQueryRepository
  let modelId: UUID
  let otherModelId: UUID
  const categoryId = randomUUID()

  const novoModelo = async (): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1, $2, $3, 10, 'x', $4)`,
      [id, `Peça ${id.slice(0, 6)}`, categoryId, `peca-${id}`]
    )
    return id
  }

  const revendedora = async (
    coords: { lat: number; lng: number } | null,
    o: { status?: string; optIn?: boolean; role?: string } = {}
  ): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status,
                          orders_opt_in, lat, lng)
       VALUES ($1, 'Rev', 'Teste', '11912345678', $2, 'x', $3, 'Rua', $4, $5, $6, $7)`,
      [
        id,
        `${id}@teste.local`,
        o.role ?? 'RESELLER',
        o.status ?? 'ACTIVE',
        o.optIn ?? true,
        coords?.lat ?? null,
        coords?.lng ?? null
      ]
    )
    return id
  }

  const peca = async (
    model: UUID,
    status: 'ASSIGNED' | 'IN_STOCK' | 'SOLD',
    resellerId: UUID | null
  ) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1, $2, $3, $4, 5, 10, $5)`,
      [id, `SN-${id}`, model, randomUUID(), status]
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

  const units = (radius = 30, at = CENTRO, model = modelId) =>
    repo.regionStock(model, at, radius)

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    repo = new CatalogTypeOrmQueryRepository(ds)
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1,'Anéis','ACTIVE')`,
      [categoryId]
    )
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM inventory_products`)
    await ds.query(`DELETE FROM products`)
    await ds.query(`DELETE FROM users`)
    modelId = await novoModelo()
    otherModelId = await novoModelo()
  })

  it('sem revendedoras: 0', async () => {
    expect(await units()).toBe(0)
  })

  it('soma peças disponíveis (ASSIGNED) do modelo em revendedoras dentro do raio', async () => {
    const a = await revendedora(PERTO)
    const b = await revendedora(MEDIO)
    await peca(modelId, 'ASSIGNED', a)
    await peca(modelId, 'ASSIGNED', a)
    await peca(modelId, 'ASSIGNED', b)
    expect(await units()).toBe(3)
    expect(await units(10)).toBe(2) // só a mais perto, pelo raio recebido
    expect(await units(1)).toBe(0)
  })

  it('não conta vendidas, estoque central, nem peças de outro modelo', async () => {
    const a = await revendedora(PERTO)
    await peca(modelId, 'SOLD', a)
    await peca(otherModelId, 'ASSIGNED', a)
    await peca(modelId, 'IN_STOCK', null)
    expect(await units()).toBe(0)
    await peca(modelId, 'ASSIGNED', a)
    expect(await units()).toBe(1)
    expect(await units(30, CENTRO, otherModelId)).toBe(1)
  })

  it('usa a distância real (Haversine), não só a caixa envolvente', async () => {
    const longe = await revendedora(CANTO_DA_CAIXA)
    await peca(modelId, 'ASSIGNED', longe)
    expect(await units(30)).toBe(0)
    expect(await units(50)).toBe(1)
  })

  it('só revendedora ativa, com opt-in e coordenadas; outros papéis não contam', async () => {
    const casos = [
      await revendedora(PERTO, { status: 'DISABLED' }),
      await revendedora(PERTO, { optIn: false }),
      await revendedora(null),
      await revendedora(PERTO, { role: 'ASSISTANT' })
    ]
    for (const id of casos) await peca(modelId, 'ASSIGNED', id)
    expect(await units()).toBe(0)
  })

  it('devolve só um número (sem nomes)', async () => {
    const a = await revendedora(PERTO)
    await peca(modelId, 'ASSIGNED', a)
    const r = await units()
    expect(typeof r).toBe('number')
  })
})
