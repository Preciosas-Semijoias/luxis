import 'reflect-metadata'
import type { UUID } from 'crypto'
import type { DataSource } from 'typeorm'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { ListFeaturedCatalogUseCase } from '@/modules/catalog/application/use-cases/list-featured-catalog.use-case'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import type { PriceResolution } from '@/modules/promotion/domain/promotion.types'
import { addCategory, addModel, makeCatalogDataSource } from './catalog-db'

const ENDS = new Date('2026-12-20T15:00:00.000Z')

describe('catálogo público: promoção na vitrine', () => {
  let ds: DataSource
  let list: ListCatalogUseCase
  let featured: ListFeaturedCatalogUseCase
  let getOne: GetCatalogItemUseCase
  let calls: { modelId: UUID; categoryId: UUID; basePrice: string }[][]
  let promoModelIds: Set<string>
  let cat: string

  // Promoção "160,00" de 40% do base para todo modelo em `promoModelIds`
  const pricing = {
    resolveForCatalog: async (
      models: { modelId: UUID; categoryId: UUID; basePrice: string }[]
    ) => {
      calls.push(models)
      return new Map<UUID, PriceResolution>(
        models.map((m) => [
          m.modelId,
          promoModelIds.has(m.modelId)
            ? {
                unitPrice: '53.94',
                basePrice: m.basePrice,
                promotionId: 'p' as UUID,
                targetId: 't' as UUID,
                endsAt: ENDS,
                remaining: 3
              }
            : {
                unitPrice: m.basePrice,
                basePrice: m.basePrice,
                promotionId: null,
                targetId: null,
                endsAt: null,
                remaining: null
              }
        ])
      )
    }
  }

  beforeEach(async () => {
    ds = await makeCatalogDataSource()
    const repo = new CatalogTypeOrmQueryRepository(ds)
    list = new ListCatalogUseCase(repo, pricing as never)
    featured = new ListFeaturedCatalogUseCase(repo, pricing as never)
    getOne = new GetCatalogItemUseCase(repo, pricing as never)
    cat = await addCategory(ds, 'Brincos')
    calls = []
    promoModelIds = new Set()
  })
  afterEach(async () => {
    await ds.destroy()
  })

  it('o item com promoção traz price = base e promotion { price, endsAt, remaining }', async () => {
    const id = await addModel(ds, { categoryId: cat, slug: 'com-promo' })
    await addModel(ds, { categoryId: cat, slug: 'sem-promo', sortOrder: 1 })
    promoModelIds.add(id)
    const { items } = await list.execute({ page: 1, limit: 12 })
    const withPromo = items.find((i) => i.slug === 'com-promo')
    const without = items.find((i) => i.slug === 'sem-promo')
    expect(withPromo?.price).toBe('89.90')
    expect(withPromo?.promotion).toEqual({
      price: '53.94',
      endsAt: '2026-12-20T15:00:00.000Z',
      remaining: 3
    })
    expect(without?.promotion).toBeNull()
  })

  it('a lista resolve os preços numa chamada só, com os modelos visíveis da página', async () => {
    for (const s of ['a', 'b', 'c']) {
      await addModel(ds, { categoryId: cat, slug: s })
    }
    await addModel(ds, { categoryId: cat, slug: 'fora', publishedAt: null })
    await list.execute({ page: 1, limit: 12 })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toHaveLength(3)
    expect(calls[0][0]).toMatchObject({ categoryId: cat, basePrice: '89.90' })
  })

  it('modelo sem preço positivo não vai para a resolução e não ganha promoção', async () => {
    const id = await addModel(ds, {
      categoryId: cat,
      slug: 'zerado',
      price: '0.00'
    })
    promoModelIds.add(id)
    const { items } = await list.execute({ page: 1, limit: 12 })
    expect(items[0].promotion).toBeNull()
    expect(calls.flat()).toHaveLength(0)
  })

  it('destaques e detalhe também trazem a promoção; um só resolve por chamada', async () => {
    const id = await addModel(ds, {
      categoryId: cat,
      slug: 'destaque',
      featured: true
    })
    promoModelIds.add(id)
    const f = await featured.execute({ limit: 8 })
    expect(f[0].promotion?.price).toBe('53.94')
    expect(calls).toHaveLength(1)
    const one = await getOne.execute('destaque')
    expect(one.promotion?.remaining).toBe(3)
    expect(one.price).toBe('89.90')
    expect(calls).toHaveLength(2)
  })

  it('sem limite: remaining null; lista vazia não consulta promoções', async () => {
    const empty = await list.execute({ page: 1, limit: 12 })
    expect(empty.items).toEqual([])
    expect(calls).toHaveLength(0)
  })

  it('só modelo visível: arquivado não aparece nem é resolvido', async () => {
    const id = await addModel(ds, {
      categoryId: cat,
      slug: 'arquivado',
      status: ProductModelStatus.ARCHIVED
    })
    promoModelIds.add(id)
    const { items } = await list.execute({ page: 1, limit: 12 })
    expect(items).toEqual([])
    expect(calls.flat()).toHaveLength(0)
    await expect(getOne.execute('arquivado')).rejects.toThrow()
  })
})
