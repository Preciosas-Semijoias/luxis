import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { ListCatalogBySlugsUseCase } from '@/modules/catalog/application/use-cases/list-catalog-by-slugs.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { createOrderExportContributor } from '@/modules/customer/application/services/order-export.contributor'
import { AddMyFavoriteUseCase } from '@/modules/favorite/application/use-cases/add-my-favorite.use-case'
import { ListMyFavoritesUseCase } from '@/modules/favorite/application/use-cases/list-my-favorites.use-case'
import { MergeFavoritesUseCase } from '@/modules/favorite/application/use-cases/merge-favorites.use-case'
import { PurgeStaleAnonymousFavoritesService } from '@/modules/favorite/application/services/purge-stale-anonymous-favorites.service'
import { RemoveMyFavoriteUseCase } from '@/modules/favorite/application/use-cases/remove-my-favorite.use-case'
import { SetAnonymousFavoriteUseCase } from '@/modules/favorite/application/use-cases/set-anonymous-favorite.use-case'
import { FavoriteCountsService } from '@/modules/favorite/application/services/favorite-counts.service'
import { createFavoritesExportContributor } from '@/modules/favorite/application/services/favorites-export.contributor'
import { FavoriteTypeOrmRepository } from '@/shared/infra/persistence/typeorm/favorite/favorite.typeorm.repository'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/**
 * Favoritos contra Postgres REAL migrado:
 *   PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest --maxWorkers=1 favorite.integration
 */
const d = pgEnabled ? describe : describe.skip

d('favoritos (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let repo: FavoriteTypeOrmRepository
  let list: ListMyFavoritesUseCase
  let add: AddMyFavoriteUseCase
  let remove: RemoveMyFavoriteUseCase
  let merge: MergeFavoritesUseCase
  let anon: SetAnonymousFavoriteUseCase
  let counts: FavoriteCountsService
  const categoryA = randomUUID() as UUID
  const categoryB = randomUUID() as UUID
  const batchId = randomUUID() as UUID

  const novaCategoria = async (id: UUID, name: string) => {
    await ds.query(
      `INSERT INTO categories (id, name, status) VALUES ($1, $2, 'ACTIVE')`,
      [id, name]
    )
  }

  const modelo = async (
    o: {
      slug?: string
      category?: UUID
      published?: boolean
      status?: string
      price?: number
    } = {}
  ): Promise<{ id: UUID; slug: string }> => {
    const id = randomUUID() as UUID
    const slug = o.slug ?? `peca-${id.slice(0, 8)}`
    await ds.query(
      `INSERT INTO product_models (id, name, category_id, suggested_price, photo_url, slug, published_at, status)
       VALUES ($1, $2, $3, $4, 'x', $5, $6, $7)`,
      [
        id,
        `Peça ${slug}`,
        o.category ?? categoryA,
        o.price ?? 100,
        slug,
        o.published === false ? null : new Date(Date.now() - 60_000),
        o.status ?? 'ACTIVE'
      ]
    )
    return { id, slug }
  }

  /** Modelo visível no catálogo: com imagem e uma unidade em estoque. */
  const modeloVisivel = async (o: { category?: UUID; price?: number } = {}) => {
    const m = await modelo(o)
    await ds.query(
      `INSERT INTO product_model_images (id, product_model_id, url, position) VALUES ($1, $2, 'https://cdn.test/a.jpg', 0)`,
      [randomUUID(), m.id]
    )
    return m
  }

  const cliente = async (): Promise<{ id: UUID; sub: string }> => {
    const id = randomUUID() as UUID
    const sub = randomUUID()
    await ds.query(
      `INSERT INTO customers (id, name, phone, email, cognito_sub, status)
       VALUES ($1, 'Maria Silva', $2, $3, $4, 'ACTIVE')`,
      [
        id,
        `119${Math.floor(10000000 + Math.random() * 89999999)}`,
        `${id}@t.local`,
        sub
      ]
    )
    return { id, sub }
  }

  const slugs = async (sub: string) => (await list.execute({ sub })).slugs

  const anonRows = (visitorId: string) =>
    ds.query(`SELECT * FROM anonymous_favorites WHERE visitor_id = $1`, [
      visitorId
    ])

  beforeAll(async () => {
    ;({ ds, drop } = await createMigratedTempDb([]))
    await novaCategoria(categoryA, 'Brincos')
    await novaCategoria(categoryB, 'Colares')
    const supplierId = randomUUID()
    await ds.query(
      `INSERT INTO suppliers (id, name, phone) VALUES ($1, 'F', '11999999999')`,
      [supplierId]
    )
    await ds.query(
      `INSERT INTO batches (id, arrival_date, supplier_id) VALUES ($1, '2020-01-01', $2)`,
      [batchId, supplierId]
    )
    repo = new FavoriteTypeOrmRepository(ds)
    list = new ListMyFavoritesUseCase(repo)
    add = new AddMyFavoriteUseCase(repo)
    remove = new RemoveMyFavoriteUseCase(repo)
    merge = new MergeFavoritesUseCase(repo)
    anon = new SetAnonymousFavoriteUseCase(repo)
    counts = new FavoriteCountsService(ds)
  }, 300_000)

  afterAll(async () => {
    await drop?.()
  })

  describe('cliente logada', () => {
    it('adicionar e remover são idempotentes; lista mais recente primeiro', async () => {
      const c = await cliente()
      const a = await modelo()
      const b = await modelo()
      await add.execute({ sub: c.sub }, a.slug)
      await add.execute({ sub: c.sub }, a.slug)
      await new Promise((r) => setTimeout(r, 5))
      await add.execute({ sub: c.sub }, b.slug)
      expect(await slugs(c.sub)).toEqual([b.slug, a.slug])
      await remove.execute({ sub: c.sub }, a.slug)
      await remove.execute({ sub: c.sub }, a.slug)
      await remove.execute({ sub: c.sub }, 'nao-existe')
      expect(await slugs(c.sub)).toEqual([b.slug])
    })

    it('recusa o 101º favorito com FAVORITES_LIMIT, mas repetir um existente segue ok', async () => {
      const c = await cliente()
      const lote: string[] = []
      for (let i = 0; i < 101; i++) lote.push((await modelo()).slug)
      for (const s of lote.slice(0, 100)) await add.execute({ sub: c.sub }, s)
      await expect(
        add.execute({ sub: c.sub }, lote[100])
      ).rejects.toMatchObject({
        name: 'FAVORITES_LIMIT',
        status: 409
      })
      await expect(
        add.execute({ sub: c.sub }, lote[0])
      ).resolves.toBeUndefined()
      expect(await slugs(c.sub)).toHaveLength(100)
    })

    it('o limite resiste a pedidos simultâneos', async () => {
      const c = await cliente()
      const lote: string[] = []
      for (let i = 0; i < 110; i++) lote.push((await modelo()).slug)
      await Promise.allSettled(lote.map((s) => add.execute({ sub: c.sub }, s)))
      expect(await slugs(c.sub)).toHaveLength(100)
    })

    it('slug desconhecido ou nunca publicado dá 404; sem perfil dá 409 PROFILE_REQUIRED e lista vazia', async () => {
      const c = await cliente()
      const rascunho = await modelo({ published: false })
      await expect(
        add.execute({ sub: c.sub }, 'nao-existe')
      ).rejects.toMatchObject({
        status: 404
      })
      await expect(
        add.execute({ sub: c.sub }, rascunho.slug)
      ).rejects.toMatchObject({
        status: 404
      })
      const semPerfil = { sub: randomUUID() }
      expect(await slugs(semPerfil.sub)).toEqual([])
      const m = await modelo()
      await expect(add.execute(semPerfil, m.slug)).rejects.toMatchObject({
        name: 'PROFILE_REQUIRED',
        status: 409
      })
    })

    it('peça que saiu do catálogo (arquivada) continua na lista e pode ser removida', async () => {
      const c = await cliente()
      const m = await modelo()
      await add.execute({ sub: c.sub }, m.slug)
      await ds.query(
        `UPDATE product_models SET status = 'ARCHIVED' WHERE id = $1`,
        [m.id]
      )
      expect(await slugs(c.sub)).toEqual([m.slug])
      await remove.execute({ sub: c.sub }, m.slug)
      expect(await slugs(c.sub)).toEqual([])
    })

    it('uma cliente não enxerga nem mexe nos favoritos da outra', async () => {
      const c1 = await cliente()
      const c2 = await cliente()
      const m = await modelo()
      await add.execute({ sub: c1.sub }, m.slug)
      expect(await slugs(c2.sub)).toEqual([])
      await remove.execute({ sub: c2.sub }, m.slug)
      expect(await slugs(c1.sub)).toEqual([m.slug])
    })
  })

  describe('merge', () => {
    it('junta a lista local, ignora slug desconhecido, apaga as linhas anônimas do visitante e é idempotente', async () => {
      const c = await cliente()
      const visitor = randomUUID()
      const a = await modelo()
      const b = await modelo()
      const e = await modelo()
      await add.execute({ sub: c.sub }, e.slug)
      await anon.execute(a.slug, visitor, true)
      await anon.execute(b.slug, visitor, true)
      expect(await anonRows(visitor)).toHaveLength(2)

      const body = {
        slugs: [a.slug, 'fantasma', b.slug, a.slug],
        visitorId: visitor
      }
      const r1 = await merge.execute({ sub: c.sub }, body)
      expect(new Set(r1.slugs)).toEqual(new Set([a.slug, b.slug, e.slug]))
      expect(r1.slugs).toHaveLength(3)
      expect(await anonRows(visitor)).toHaveLength(0)

      const r2 = await merge.execute({ sub: c.sub }, body)
      expect(r2.slugs).toEqual(r1.slugs)
      const [{ n }] = await ds.query(
        `SELECT COUNT(*)::int AS n FROM customer_favorites WHERE customer_id = $1`,
        [c.id]
      )
      expect(n).toBe(3)
    })

    it('não conta em dobro: depois do merge o total do modelo é só a logada', async () => {
      const c = await cliente()
      const visitor = randomUUID()
      const m = await modelo()
      await anon.execute(m.slug, visitor, true)
      expect((await counts.countByModelIds([m.id])).get(m.id)).toEqual({
        logged: 0,
        anonymous: 1
      })
      await merge.execute(
        { sub: c.sub },
        { slugs: [m.slug], visitorId: visitor }
      )
      expect((await counts.countByModelIds([m.id])).get(m.id)).toEqual({
        logged: 1,
        anonymous: 0
      })
    })

    it('corrida: merge espera a trava af:<visitante> de um PUT anônimo em curso e não deixa linha contada em dobro', async () => {
      const c = await cliente()
      const visitor = randomUUID()
      const m = await modelo()
      const qr = ds.createQueryRunner()
      await qr.connect()
      await qr.startTransaction()
      await qr.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `af:${visitor}`
      ])
      let done = false
      const merging = merge
        .execute({ sub: c.sub }, { slugs: [m.slug], visitorId: visitor })
        .then(() => {
          done = true
        })
      await new Promise((r) => setTimeout(r, 400))
      expect(done).toBe(false)
      await qr.query(
        `INSERT INTO anonymous_favorites (visitor_id, product_model_id) VALUES ($1, $2)`,
        [visitor, m.id]
      )
      await qr.commitTransaction()
      await qr.release()
      await merging
      expect(await anonRows(visitor)).toHaveLength(0)
      expect((await counts.countByModelIds([m.id])).get(m.id)).toEqual({
        logged: 1,
        anonymous: 0
      })
    })

    it('respeita o limite de 100 (os já salvos têm prioridade; a ordem da lista local vale)', async () => {
      const c = await cliente()
      const existentes: string[] = []
      for (let i = 0; i < 95; i++) existentes.push((await modelo()).slug)
      for (const s of existentes) await add.execute({ sub: c.sub }, s)
      const novos: string[] = []
      for (let i = 0; i < 10; i++) novos.push((await modelo()).slug)
      const r = await merge.execute({ sub: c.sub }, { slugs: novos })
      expect(r.slugs).toHaveLength(100)
      // primeiros 5 da lista local (mais recentes) entram, os outros 5 ficam de fora
      for (const s of novos.slice(0, 5)) expect(r.slugs).toContain(s)
      for (const s of novos.slice(5)) expect(r.slugs).not.toContain(s)
    })

    it('slug de peça nunca publicada é ignorado; visitorId alheio só apaga linhas, nunca vira favorito sem estar no corpo', async () => {
      const c = await cliente()
      const outro = randomUUID()
      const rascunho = await modelo({ published: false })
      const m = await modelo()
      await anon.execute(m.slug, outro, true)
      const r = await merge.execute(
        { sub: c.sub },
        { slugs: [rascunho.slug], visitorId: outro }
      )
      expect(r.slugs).toEqual([])
    })

    it('sem perfil devolve 409 PROFILE_REQUIRED', async () => {
      await expect(
        merge.execute({ sub: randomUUID() }, { slugs: [] })
      ).rejects.toMatchObject({ name: 'PROFILE_REQUIRED' })
    })
  })

  describe('anônimo', () => {
    it('unicidade por (visitante, modelo): repetir não duplica; remover apaga', async () => {
      const v = randomUUID()
      const m = await modelo()
      await anon.execute(m.slug, v, true)
      await anon.execute(m.slug, v, true)
      expect(await anonRows(v)).toHaveLength(1)
      await anon.execute(m.slug, v, false)
      await anon.execute(m.slug, v, false)
      expect(await anonRows(v)).toHaveLength(0)
    })

    it('slug desconhecido ou nunca publicado: não cria nada e não lança (sem enumeração)', async () => {
      const v = randomUUID()
      const rascunho = await modelo({ published: false })
      await expect(anon.execute('nao-existe', v, true)).resolves.toBeUndefined()
      await expect(
        anon.execute(rascunho.slug, v, true)
      ).resolves.toBeUndefined()
      expect(await anonRows(v)).toHaveLength(0)
    })

    it('máximo de 100 por visitante, também sob concorrência; sem erro', async () => {
      const v = randomUUID()
      const lote: string[] = []
      for (let i = 0; i < 110; i++) lote.push((await modelo()).slug)
      await Promise.all(lote.map((s) => anon.execute(s, v, true)))
      expect(await anonRows(v)).toHaveLength(100)
    })

    it('não grava IP nem nada além de visitante, modelo e datas', async () => {
      const cols: { column_name: string }[] = await ds.query(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'anonymous_favorites' ORDER BY 1`
      )
      expect(cols.map((c) => c.column_name)).toEqual([
        'created_at',
        'last_seen_at',
        'product_model_id',
        'visitor_id'
      ])
    })

    it('rotina apaga anônimas com last_seen_at há mais de 12 meses e mantém as recentes', async () => {
      const velho = randomUUID()
      const novo = randomUUID()
      const m = await modelo()
      await anon.execute(m.slug, velho, true)
      await anon.execute(m.slug, novo, true)
      await ds.query(
        `UPDATE anonymous_favorites SET last_seen_at = now() - interval '13 months' WHERE visitor_id = $1`,
        [velho]
      )
      const purge = new PurgeStaleAnonymousFavoritesService(repo, {
        isFavoritesPurgeEnabled: () => false
      } as never)
      const { deleted } = await purge.runOnce()
      expect(deleted).toBeGreaterThanOrEqual(1)
      expect(await anonRows(velho)).toHaveLength(0)
      expect(await anonRows(novo)).toHaveLength(1)
    })

    it('atividade do visitante renova last_seen_at das suas linhas', async () => {
      const v = randomUUID()
      const a = await modelo()
      const b = await modelo()
      await anon.execute(a.slug, v, true)
      await ds.query(
        `UPDATE anonymous_favorites SET last_seen_at = now() - interval '13 months' WHERE visitor_id = $1`,
        [v]
      )
      await anon.execute(b.slug, v, true)
      const rows: { last_seen_at: Date }[] = await anonRows(v)
      for (const r of rows) {
        expect(Date.now() - new Date(r.last_seen_at).getTime()).toBeLessThan(
          60_000
        )
      }
    })
  })

  const comEstoque = (modelId: UUID) => inserirProduto(modelId)

  describe('by-slugs', () => {
    const ENDS_AT = new Date(Date.now() + 86_400_000)
    const pricing = {
      resolveForCatalog: async (models: { modelId: UUID }[]) =>
        new Map(
          models.map((m) => [
            m.modelId,
            {
              unitPrice: '80.00',
              basePrice: '100.00',
              promotionId: randomUUID(),
              targetId: randomUUID(),
              endsAt: ENDS_AT,
              remaining: null
            }
          ])
        )
    }

    it('devolve os visíveis com os mesmos preços/promoção do catálogo e manda o resto para missing', async () => {
      const catalog = new CatalogTypeOrmQueryRepository(ds)
      const porSlugs = new ListCatalogBySlugsUseCase(catalog, pricing as never)
      const todos = new ListCatalogUseCase(catalog, pricing as never)
      const v1 = await modeloVisivel({ price: 100 })
      const v2 = await modeloVisivel({ price: 100 })
      const semImagem = await modelo()
      const arquivado = await modeloVisivel()
      await ds.query(
        `UPDATE product_models SET status = 'ARCHIVED' WHERE id = $1`,
        [arquivado.id]
      )
      await comEstoque(v1.id)
      await comEstoque(v2.id)
      const r = await porSlugs.execute([
        v2.slug,
        semImagem.slug,
        'fantasma',
        arquivado.slug,
        v1.slug,
        v2.slug
      ])
      const pagina = await todos.execute({ page: 1, limit: 48 })
      const visiveis = new Set(pagina.items.map((i) => i.slug))
      for (const item of r.items) expect(visiveis.has(item.slug)).toBe(true)
      expect(new Set([...r.items.map((i) => i.slug), ...r.missing])).toEqual(
        new Set([v1.slug, v2.slug, semImagem.slug, 'fantasma', arquivado.slug])
      )
      expect(r.missing).toEqual(
        expect.arrayContaining([semImagem.slug, 'fantasma', arquivado.slug])
      )
    })

    it('com estoque, itens saem na ordem pedida e idênticos ao catálogo', async () => {
      const catalog = new CatalogTypeOrmQueryRepository(ds)
      const porSlugs = new ListCatalogBySlugsUseCase(catalog, pricing as never)
      const todos = new ListCatalogUseCase(catalog, pricing as never)
      const a = await modeloVisivel()
      const b = await modeloVisivel()
      await comEstoque(a.id)
      await comEstoque(b.id)
      const r = await porSlugs.execute([b.slug, a.slug])
      expect(r.items.map((i) => i.slug)).toEqual([b.slug, a.slug])
      expect(r.missing).toEqual([])
      const pagina = await todos.execute({ page: 1, limit: 48 })
      for (const item of r.items) {
        expect(pagina.items.find((i) => i.slug === item.slug)).toEqual(item)
      }
      expect(r.items[0].promotion?.price).toBe('80.00')
    })

    it('mais de 100 slugs é recusado', async () => {
      const catalog = new CatalogTypeOrmQueryRepository(ds)
      const porSlugs = new ListCatalogBySlugsUseCase(catalog, pricing as never)
      const demais = Array.from({ length: 101 }, (_, i) => `s-${i}`)
      await expect(porSlugs.execute(demais)).rejects.toMatchObject({
        status: 400
      })
    })
  })

  describe('contagem', () => {
    it('por modelo: 2 logadas + 3 anônimas = 5 (logged 2, anonymous 3); modelo sem favorito vem zerado', async () => {
      const m = await modelo()
      const zero = await modelo()
      for (let i = 0; i < 2; i++) {
        const c = await cliente()
        await add.execute({ sub: c.sub }, m.slug)
      }
      for (let i = 0; i < 3; i++) await anon.execute(m.slug, randomUUID(), true)
      const r = await counts.countByModelIds([m.id, zero.id])
      expect(r.get(m.id)).toEqual({ logged: 2, anonymous: 3 })
      expect(r.get(zero.id)).toEqual({ logged: 0, anonymous: 0 })
      expect((await counts.countByModelIds([])).size).toBe(0)
    })

    it('por categoria soma os modelos sem duplicar (e não mistura categorias)', async () => {
      const cat = randomUUID() as UUID
      await novaCategoria(cat, `Cat ${cat.slice(0, 4)}`)
      const m1 = await modelo({ category: cat })
      const m2 = await modelo({ category: cat })
      const fora = await modelo({ category: categoryB })
      const c = await cliente()
      await add.execute({ sub: c.sub }, m1.slug)
      await add.execute({ sub: c.sub }, m2.slug)
      await add.execute({ sub: c.sub }, fora.slug)
      const v = randomUUID()
      await anon.execute(m1.slug, v, true)
      await anon.execute(m2.slug, v, true)
      const r = await counts.countByCategory()
      expect(r.get(cat)).toEqual({ logged: 2, anonymous: 2 })
    })
  })

  describe('LGPD', () => {
    it('apagar a cliente remove customer_favorites; anonimizar (conta mantida por venda) também', async () => {
      const c = await cliente()
      const m = await modelo()
      await add.execute({ sub: c.sub }, m.slug)
      await ds.query(`DELETE FROM customers WHERE id = $1`, [c.id])
      const [{ n }] = await ds.query(
        `SELECT COUNT(*)::int AS n FROM customer_favorites WHERE customer_id = $1`,
        [c.id]
      )
      expect(n).toBe(0)
    })

    it('anonimização do repositório de clientes apaga os favoritos', async () => {
      const { CustomerTypeOrmRepository } = await import(
        '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
      )
      const { CustomerTypeOrmEntity } = await import(
        '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
      )
      const customers = new CustomerTypeOrmRepository(
        ds.getRepository(CustomerTypeOrmEntity)
      )
      const c = await cliente()
      const m = await modelo()
      await add.execute({ sub: c.sub }, m.slug)
      await customers.anonymize(c.id)
      const [{ n }] = await ds.query(
        `SELECT COUNT(*)::int AS n FROM customer_favorites WHERE customer_id = $1`,
        [c.id]
      )
      expect(n).toBe(0)
    })

    it('anonimização é atômica: se o UPDATE falha, os favoritos continuam', async () => {
      const { CustomerTypeOrmRepository } = await import(
        '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
      )
      const { CustomerTypeOrmEntity } = await import(
        '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
      )
      const customers = new CustomerTypeOrmRepository(
        ds.getRepository(CustomerTypeOrmEntity)
      )
      const c = await cliente()
      const m = await modelo()
      await add.execute({ sub: c.sub }, m.slug)
      await ds.query(`CREATE OR REPLACE FUNCTION fav_boom() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'boom'; END $$ LANGUAGE plpgsql`)
      await ds.query(
        `CREATE TRIGGER fav_boom_t BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION fav_boom()`
      )
      try {
        await expect(customers.anonymize(c.id)).rejects.toThrow()
      } finally {
        await ds.query(`DROP TRIGGER fav_boom_t ON customers`)
      }
      expect(await slugs(c.sub)).toEqual([m.slug])
    })

    it.each(['add', 'merge'] as const)(
      'corrida anonimização x %s: quem esperava a trava cf: não grava em conta já anonimizada',
      async (op) => {
        const c = await cliente()
        const m = await modelo()
        const qr = ds.createQueryRunner()
        await qr.connect()
        await qr.startTransaction()
        // Segura a trava como a anonimização faz e zera o cognito_sub dentro dela.
        await qr.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
          `cf:${c.id}`
        ])
        const pending =
          op === 'add' ? repo.add(c.id, m.slug) : repo.merge(c.id, [m.slug])
        await new Promise((r) => setTimeout(r, 300))
        await qr.query(
          `UPDATE customers SET cognito_sub = NULL WHERE id = $1`,
          [c.id]
        )
        await qr.commitTransaction()
        await qr.release()
        await pending
        const [{ n }] = await ds.query(
          `SELECT COUNT(*)::int AS n FROM customer_favorites WHERE customer_id = $1`,
          [c.id]
        )
        expect(n).toBe(0)
      }
    )

    it('o export traz os slugs dos favoritos', async () => {
      const c = await cliente()
      const a = await modelo()
      const b = await modelo()
      await add.execute({ sub: c.sub }, a.slug)
      await add.execute({ sub: c.sub }, b.slug)
      const out = await createFavoritesExportContributor(ds).contribute(c.id)
      expect(out).toEqual(expect.arrayContaining([a.slug, b.slug]))
      expect(out).toHaveLength(2)
      expect(createFavoritesExportContributor(ds).key).toBe('favorites')
      expect(createOrderExportContributor(ds).key).toBe('orders')
    })
  })

  const inserirProduto = async (modelId: UUID) => {
    await ds.query(
      `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status, created_at)
       VALUES ($1, $2, $3, $4, 10, 100, 'IN_STOCK', '2020-01-01')`,
      [
        randomUUID(),
        `0126A-AA-AAA-${randomUUID().slice(0, 6)}`,
        modelId,
        batchId
      ]
    )
  }
})
