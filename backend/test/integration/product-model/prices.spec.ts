import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'
import { ProductModelPriceTypeOrmQuery } from '@/shared/infra/persistence/typeorm/product-model/product-model-price.typeorm-query'

/**
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 product-model/prices
 */
const d = pgEnabled ? describe : describe.skip

d('preços por modelo (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let query: ProductModelPriceTypeOrmQuery
  const cat = randomUUID()
  const supplierA = randomUUID()
  const supplierB = randomUUID()
  const batch1 = randomUUID()
  const batch2 = randomUUID()

  const model = async (name: string, slug: string): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug)
       VALUES ($1,$2,$3,10,'x',$4)`,
      [id, name, cat, slug]
    )
    return id
  }
  const piece = (
    modelId: string,
    price: number,
    status: string,
    batchId: string,
    cost = 7
  ) =>
    ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [randomUUID(), randomUUID(), modelId, batchId, cost, price, status]
    )

  let anel: UUID
  let vendido: UUID
  let vazio: UUID

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([
      ProductModelTypeOrmEntity,
      ProductModelImageTypeOrmEntity
    ]))
    query = new ProductModelPriceTypeOrmQuery(
      ds.getRepository(ProductModelTypeOrmEntity)
    )
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1,'Ouro Fino','11999999999'),($2,'Brilho','11888888888')`,
      [supplierA, supplierB]
    )
    await ds.query(
      `INSERT INTO batches (id, arrival_date, supplier_id) VALUES ($1,'2026-02-01',$3),($2,'2026-04-01',$4)`,
      [batch1, batch2, supplierA, supplierB]
    )
    anel = await model('Anel Solitario', 'anel')
    vendido = await model('Brinco Gota', 'brinco')
    vazio = await model('Colar Vazio', 'colar')
    await piece(anel, 100, 'IN_STOCK', batch1)
    await piece(anel, 100, 'ASSIGNED', batch1)
    await piece(anel, 120, 'IN_STOCK', batch2)
    await piece(anel, 90, 'SOLD', batch1) // vendida: fora da faixa
    await piece(vendido, 40, 'SOLD', batch1)
    await piece(vendido, 55, 'SOLD', batch2)
  })
  afterAll(async () => drop?.())

  const byId = async () =>
    new Map((await query.findAll()).map((r) => [r.modelId, r]))

  it('faixa e detalhe só com as peças em estoque (IN_STOCK e ASSIGNED)', async () => {
    const r = (await byId()).get(anel)!
    expect(r.inStockCount).toBe(3)
    expect(r.minPrice).toBe(100)
    expect(r.maxPrice).toBe(120)
    expect(r.prices.map((p) => [p.salePrice, p.quantity])).toEqual([
      [100, 2],
      [120, 1]
    ])
    expect(r.prices[0].suppliers).toEqual(['Ouro Fino'])
    expect(r.prices[1].suppliers).toEqual(['Brilho'])
    expect(r.prices[0].batchCodes).toEqual([batch1.slice(0, 8)])
    expect(new Date(r.prices[1].lastArrivalAt).toISOString().slice(0, 10)).toBe(
      '2026-04-01'
    )
  })

  it('sem estoque: faixa e detalhe sobre todas as peças, inStockCount 0', async () => {
    const r = (await byId()).get(vendido)!
    expect(r.inStockCount).toBe(0)
    expect(r.minPrice).toBe(40)
    expect(r.maxPrice).toBe(55)
    expect(r.prices).toHaveLength(2)
  })

  it('modelo sem peças aparece com faixa nula e sem linhas', async () => {
    const r = (await byId()).get(vazio)!
    expect(r).toEqual({
      modelId: vazio,
      inStockCount: 0,
      minPrice: null,
      maxPrice: null,
      prices: []
    })
  })

  it('nunca expõe custo', async () => {
    const json = JSON.stringify(await query.findAll()).toLowerCase()
    expect(json).not.toContain('cost')
    expect(json).not.toContain('custo')
  })
})
