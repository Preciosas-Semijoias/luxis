import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Filtro do catálogo por campanha: peças com promoção vigente ligada à campanha
 * (alvo por peça, categoria ou catálogo todo); mesma visibilidade do catálogo.
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 catalog-campaign-filter
 */
const d = pgEnabled ? describe : describe.skip

d('Catálogo ?campaign= (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: CatalogTypeOrmQueryRepository
  const userId = randomUUID() as UUID
  const catA = randomUUID()
  const catB = randomUUID()
  let anel: UUID
  let brinco: UUID
  let colar: UUID
  let campaignId: string
  const DAY = 86_400_000
  const day = (n: number) => new Date(Date.now() + n * DAY)

  const model = async (
    name: string,
    cat: string,
    visible = true
  ): Promise<UUID> => {
    const id = randomUUID() as UUID
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, published_at)
       VALUES ($1,$2,$3,100,'foto',$4, $5)`,
      [
        id,
        name,
        cat,
        name.toLowerCase(),
        visible ? new Date(Date.now() - DAY) : null
      ]
    )
    await ds.query(
      `INSERT INTO product_model_images (product_model_id, url, position) VALUES ($1,'https://cdn/x.jpg',0)`,
      [id]
    )
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
       VALUES ($1,$2,$3,$4,5,10,'IN_STOCK')`,
      [randomUUID(), `SN-${id}`, id, randomUUID()]
    )
    return id
  }
  const campaign = async (
    slug: string,
    s: number,
    e: number,
    archived = false
  ) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO campaigns (id,name,slug,starts_at,ends_at,palette,header_mode,title,created_by,archived_at)
       VALUES ($1,$2,$2,$3,$4,'vinho','TEXT','T',$5,$6)`,
      [id, slug, day(s), day(e), userId, archived ? new Date() : null]
    )
    return id
  }
  const promo = async (
    campaign: string | null,
    target: { model?: UUID; category?: string },
    s = -1,
    e = 3,
    endedAt: Date | null = null
  ) => {
    const id = randomUUID()
    await ds.query(
      `INSERT INTO promotions (id,name,kind,starts_at,ends_at,ended_at,created_by,campaign_id)
       VALUES ($1,'P','PERCENT_OFF',$2,$3,$4,$5,$6)`,
      [id, day(s), day(e), endedAt, userId, campaign]
    )
    await ds.query(
      `INSERT INTO promotion_targets (id,promotion_id,product_model_id,category_id,value)
       VALUES ($1,$2,$3,$4,10)`,
      [randomUUID(), id, target.model ?? null, target.category ?? null]
    )
  }
  const slugs = async (campaignSlug: string) =>
    (
      await repo.list({
        campaignSlug,
        campaignNow: new Date(),
        page: 1,
        limit: 48
      })
    ).items
      .map((i) => i.slug)
      .sort()

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    repo = new CatalogTypeOrmQueryRepository(ds)
    await ds.query(
      `INSERT INTO users (id, name, surname, phone, email, password_hash, role, residence, status, orders_opt_in)
       VALUES ($1, 'Adm', 'X', '11912345678', $2, 'x', 'ADMIN', 'Rua', 'ACTIVE', false)`,
      [userId, `${userId}@teste.local`]
    )
    await ds.query(
      `INSERT INTO categories (id,name,status) VALUES ($1,'A','ACTIVE'),($2,'B','ACTIVE')`,
      [catA, catB]
    )
    anel = await model('Anel', catA)
    brinco = await model('Brinco', catA)
    colar = await model('Colar', catB)
    await model('Escondido', catA, false)
  })
  afterAll(async () => {
    await drop?.()
  })
  beforeEach(async () => {
    await ds.query(`DELETE FROM promotions`)
    await ds.query(`DELETE FROM campaigns`)
    campaignId = await campaign('natal', -1, 5)
  })

  it('alvo por peça: só a peça da promoção ligada', async () => {
    await promo(campaignId, { model: anel })
    expect(await slugs('natal')).toEqual(['anel'])
  })

  it('alvo por categoria: todas as peças da categoria', async () => {
    await promo(campaignId, { category: catA })
    expect(await slugs('natal')).toEqual(['anel', 'brinco'])
  })

  it('alvo catálogo todo: todas as peças visíveis, nunca as escondidas', async () => {
    await promo(campaignId, {})
    expect(await slugs('natal')).toEqual(['anel', 'brinco', 'colar'])
    expect(await slugs('natal')).not.toContain('escondido')
  })

  it('promoção não ligada à campanha não entra', async () => {
    await promo(null, { model: anel })
    expect(await slugs('natal')).toEqual([])
  })

  it('promoção fora da vigência ou encerrada à mão não entra', async () => {
    await promo(campaignId, { model: anel }, -5, -2)
    await promo(campaignId, { model: brinco }, -1, 3, new Date())
    await promo(campaignId, { model: colar }, 1, 3)
    expect(await slugs('natal')).toEqual([])
  })

  it('slug desconhecido ou campanha sem ofertas: vazio, não erro', async () => {
    expect(await slugs('nao-existe')).toEqual([])
    expect(await slugs('natal')).toEqual([])
  })

  it('fora da janela da campanha (agendada, encerrada, arquivada): vazio', async () => {
    const futura = await campaign('futura', 10, 20)
    const passada = await campaign('passada', -20, -10)
    const arq = await campaign('arq', -1, 5, true) // janela vigente, mas arquivada
    for (const c of [futura, passada, arq])
      await promo(c, { model: anel }, -30, 50)
    expect(await slugs('futura')).toEqual([])
    expect(await slugs('passada')).toEqual([])
    expect(await slugs('arq')).toEqual([])
  })

  it('combina com a categoria e a busca; total e paginação batem', async () => {
    await promo(campaignId, {})
    const r = await repo.list({
      campaignSlug: 'natal',
      campaignNow: new Date(),
      categoryId: catB,
      page: 1,
      limit: 12
    })
    expect(r.items.map((i) => i.slug)).toEqual(['colar'])
    expect(r.total).toBe(1)
    const p = await repo.list({
      campaignSlug: 'natal',
      campaignNow: new Date(),
      page: 2,
      limit: 2
    })
    expect(p.total).toBe(3)
    expect(p.items).toHaveLength(1)
  })

  it('sem campaignSlug o catálogo continua igual', async () => {
    const r = await repo.list({ page: 1, limit: 48 })
    expect(r.items.map((i) => i.slug).sort()).toEqual([
      'anel',
      'brinco',
      'colar'
    ])
  })
})
