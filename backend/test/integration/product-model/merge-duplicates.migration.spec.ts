import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'
import { migrations } from '@/shared/infra/database/migrations'
import { CreateOrderItems1789081600000 } from '@/shared/infra/database/migrations/1789081600000-CreateOrderItems'
import { SaleOrderLink1789081700000 } from '@/shared/infra/database/migrations/1789081700000-SaleOrderLink'
import { AddOrderConfirmationFields1789081800000 } from '@/shared/infra/database/migrations/1789081800000-AddOrderConfirmationFields'
import { CreatePromotions1789081900000 } from '@/shared/infra/database/migrations/1789081900000-CreatePromotions'
import { CreateCartRules1789082000000 } from '@/shared/infra/database/migrations/1789082000000-CreateCartRules'
import { AddConfirmedDiscount1789082100000 } from '@/shared/infra/database/migrations/1789082100000-AddConfirmedDiscount'
import { AddCampaignLinks1789082700000 } from '@/shared/infra/database/migrations/1789082700000-AddCampaignLinks'
import { AddResellerCatalogLink1789083200000 } from '@/shared/infra/database/migrations/1789083200000-AddResellerCatalogLink'
import { HardenCartRules1789082200000 } from '@/shared/infra/database/migrations/1789082200000-HardenCartRules'
import { RenameLeadsToOrders1789081500000 } from '@/shared/infra/database/migrations/1789081500000-RenameLeadsToOrders'
import { MergeDuplicateProductModels1789080800000 } from '@/shared/infra/database/migrations/1789080800000-MergeDuplicateProductModels'

/**
 * Migração que une modelos duplicados, contra um Postgres REAL. Ative com:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npm --prefix backend test -- --maxWorkers=1 merge-duplicates
 * Cria um banco temporário, migra até antes desta migração, insere dados
 * antigos (duplicados) e roda só a migração nova.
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

d('MergeDuplicateProductModels (Postgres real)', () => {
  const dbName = `preciosas_merge_${randomUUID().replace(/-/g, '').slice(0, 10)}`
  let admin: DataSource
  let ds: DataSource

  const catA = randomUUID()
  const catB = randomUUID()
  const catC = randomUUID()
  const m = {
    a1: randomUUID(), // publicado, sobra
    a2: randomUUID(),
    a3: randomUUID(),
    b1: randomUUID(), // mesmo nome, outra categoria
    c1: randomUUID(), // publicado, mais peças, sobra
    c2: randomUUID() // publicado
  }
  const insertModel = (
    id: string,
    name: string,
    cat: string,
    slug: string,
    published: boolean,
    price = 10
  ) =>
    ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        id,
        name,
        cat,
        price,
        `foto-${slug}`,
        slug,
        published ? new Date() : null
      ]
    )
  const insertImages = async (id: string, urls: string[]) => {
    for (const [i, url] of urls.entries())
      await ds.query(
        `INSERT INTO product_model_images (product_model_id, url, position) VALUES ($1,$2,$3)`,
        [id, url, i]
      )
  }
  const insertPiece = (modelId: string, price: number, createdAt: string) =>
    ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1,$2,$3,$4,5,$5,'IN_STOCK',$6)`,
      [randomUUID(), randomUUID(), modelId, randomUUID(), price, createdAt]
    )
  const insertLead = async (modelId: string) => {
    const customerId = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone) VALUES ($1,'Cliente','11987654321')`,
      [customerId]
    )
    await ds.query(
      `INSERT INTO leads (id, code, customer_id, product_model_id, assigned_by, status)
       VALUES ($1,$2,$3,$4,'FALLBACK_ADMIN','NEW')`,
      [
        randomUUID(),
        randomUUID().slice(0, 6).toUpperCase(),
        customerId,
        modelId
      ]
    )
  }

  beforeAll(async () => {
    admin = await new DataSource({ ...conn, database: 'postgres' }).initialize()
    await admin.query(`CREATE DATABASE "${dbName}"`)
    ds = await new DataSource({
      ...conn,
      database: dbName,
      migrations: migrations.filter(
        (mig) =>
          mig !== MergeDuplicateProductModels1789080800000 &&
          // o teste usa o esquema antigo (leads): fica antes do rename
          mig !== RenameLeadsToOrders1789081500000 &&
          mig !== CreateOrderItems1789081600000 &&
          mig !== SaleOrderLink1789081700000 &&
          mig !== AddOrderConfirmationFields1789081800000 &&
          mig !== CreatePromotions1789081900000 &&
          mig !== CreateCartRules1789082000000 &&
          mig !== AddConfirmedDiscount1789082100000 &&
          mig !== HardenCartRules1789082200000 &&
          // depende das tabelas de promoções e regras, que este teste não cria
          mig !== AddCampaignLinks1789082700000 &&
          // altera a tabela orders
          mig !== AddResellerCatalogLink1789083200000
      ),
      migrationsRun: false
    }).initialize()
    await ds.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`)
    await ds.runMigrations()

    await insertModel(m.a1, 'Anel Solitário', catA, 'anel-1', true, 100)
    await insertModel(m.a2, 'anel  solitario', catA, 'anel-2', false)
    await insertModel(m.a3, 'ANEL SOLITARIO ', catA, 'anel-3', false)
    await insertModel(m.b1, 'Anel Solitário', catB, 'anel-4', false, 50)
    await insertModel(m.c1, 'Colar', catC, 'colar-1', true)
    await insertModel(m.c2, 'colar', catC, 'colar-2', true)
    await insertImages(
      m.a1,
      [0, 1, 2, 3, 4, 5].map((i) => `u1-${i}`)
    )
    await insertImages(m.a2, [
      'u1-0',
      ...[1, 2, 3, 4, 5, 6].map((i) => `u2-${i}`)
    ])
    await insertPiece(m.a1, 100, '2026-01-01')
    await insertPiece(m.a2, 120, '2026-03-01')
    await insertPiece(m.a2, 130, '2026-05-01') // mais recente
    await insertPiece(m.a2, 110, '2026-02-01')
    await insertPiece(m.b1, 50, '2026-01-01')
    await insertPiece(m.c1, 20, '2026-01-01')
    await insertPiece(m.c1, 21, '2026-01-02')
    await insertPiece(m.c2, 22, '2026-01-03')
    await insertLead(m.a1)
    await insertLead(m.a2)
    await insertLead(m.c2)

    const qr = ds.createQueryRunner()
    await qr.startTransaction()
    await new MergeDuplicateProductModels1789080800000().up(qr)
    await qr.commitTransaction()
    await qr.release()
  })

  afterAll(async () => {
    await ds?.destroy()
    await admin?.query(`DROP DATABASE IF EXISTS "${dbName}"`)
    await admin?.destroy()
  })

  it('deixa um modelo por (nome normalizado, categoria)', async () => {
    const rows = await ds.query(
      `SELECT category_id, identity_key, count(*)::int AS n
         FROM product_models GROUP BY 1,2`
    )
    expect(rows).toHaveLength(3)
    expect(rows.every((r: { n: number }) => r.n === 1)).toBe(true)
    const a = await ds.query(
      `SELECT id FROM product_models WHERE category_id=$1`,
      [catA]
    )
    expect(a.map((r: { id: string }) => r.id)).toEqual([m.a1])
    const b = await ds.query(
      `SELECT id FROM product_models WHERE category_id=$1`,
      [catB]
    )
    expect(b.map((r: { id: string }) => r.id)).toEqual([m.b1])
  })

  it('sobra o publicado; com dois publicados, o de mais peças', async () => {
    const c = await ds.query(
      `SELECT id FROM product_models WHERE category_id=$1`,
      [catC]
    )
    expect(c.map((r: { id: string }) => r.id)).toEqual([m.c1])
  })

  it('não perde peças nem leads: só mudam os model_id', async () => {
    const [{ n: pieces }] = await ds.query(
      `SELECT count(*)::int AS n FROM products`
    )
    const [{ n: leads }] = await ds.query(
      `SELECT count(*)::int AS n FROM leads`
    )
    expect(pieces).toBe(8)
    expect(leads).toBe(3)
    const [{ n: orphanPieces }] = await ds.query(
      `SELECT count(*)::int AS n FROM products WHERE model_id NOT IN (SELECT id FROM product_models)`
    )
    expect(orphanPieces).toBe(0)
    const [{ n: onA1 }] = await ds.query(
      `SELECT count(*)::int AS n FROM products WHERE model_id=$1`,
      [m.a1]
    )
    expect(onA1).toBe(4)
    const leadModels = await ds.query(
      `SELECT DISTINCT product_model_id FROM leads ORDER BY 1`
    )
    expect(
      leadModels
        .map((r: { product_model_id: string }) => r.product_model_id)
        .sort()
    ).toEqual([m.a1, m.c1].sort())
  })

  it('galeria: sobrevivente primeiro, sem URL repetida, até 10; excedente no registro', async () => {
    const imgs = await ds.query(
      `SELECT url, position FROM product_model_images WHERE product_model_id=$1 ORDER BY position`,
      [m.a1]
    )
    expect(imgs.map((r: { url: string }) => r.url)).toEqual([
      'u1-0',
      'u1-1',
      'u1-2',
      'u1-3',
      'u1-4',
      'u1-5',
      'u2-1',
      'u2-2',
      'u2-3',
      'u2-4'
    ])
    expect(imgs.map((r: { position: number }) => r.position)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9
    ])
    const [reg] = await ds.query(
      `SELECT overflow_image_urls FROM product_model_merges WHERE old_id=$1`,
      [m.a2]
    )
    expect(reg.overflow_image_urls).toEqual(['u2-5', 'u2-6'])
  })

  it('suggested_price do sobrevivente = preço da peça mais recente', async () => {
    const [a] = await ds.query(
      `SELECT suggested_price FROM product_models WHERE id=$1`,
      [m.a1]
    )
    expect(Number(a.suggested_price)).toBe(130)
    const [b] = await ds.query(
      `SELECT suggested_price FROM product_models WHERE id=$1`,
      [m.b1]
    )
    expect(Number(b.suggested_price)).toBe(50)
  })

  it('registra cada descartado com slug antigo e quem sobrou', async () => {
    const rows = await ds.query(
      `SELECT old_id, old_slug, kept_id FROM product_model_merges ORDER BY old_slug`
    )
    expect(rows).toEqual([
      { old_id: m.a2, old_slug: 'anel-2', kept_id: m.a1 },
      { old_id: m.a3, old_slug: 'anel-3', kept_id: m.a1 },
      { old_id: m.c2, old_slug: 'colar-2', kept_id: m.c1 }
    ])
  })

  it('o índice único impede nascer outro (nome normalizado, categoria)', async () => {
    await expect(
      ds.query(
        `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, identity_key)
         VALUES ($1,'Anel Solitário',$2,1,'x','anel-novo','anel solitario')`,
        [randomUUID(), catA]
      )
    ).rejects.toThrow()
  })
})
