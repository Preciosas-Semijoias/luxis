import 'reflect-metadata'
import type { DataSource } from 'typeorm'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogBySlugsUseCase } from '@/modules/catalog/application/use-cases/list-catalog-by-slugs.use-case'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { ProductModelSlugHistoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-slug-history.typeorm.entity'
import { addCategory, addModel, makeCatalogDataSource } from './catalog-db'
import { noPromotionPricing } from './no-promotions'

describe('catálogo público: slug antigo de modelo renomeado pelo admin', () => {
  let ds: DataSource
  let bySlugs: ListCatalogBySlugsUseCase
  let getOne: GetCatalogItemUseCase
  let cat: string

  const alias = (slug: string, productModelId: string) =>
    ds
      .getRepository(ProductModelSlugHistoryTypeOrmEntity)
      .insert({ slug, productModelId } as never)

  beforeEach(async () => {
    ds = await makeCatalogDataSource()
    const repo = new CatalogTypeOrmQueryRepository(ds)
    bySlugs = new ListCatalogBySlugsUseCase(repo, noPromotionPricing as never)
    getOne = new GetCatalogItemUseCase(repo, noPromotionPricing as never)
    cat = await addCategory(ds, 'Anéis')
  })
  afterEach(async () => {
    await ds.destroy()
  })

  it('by-slugs: slug antigo traz a peça com o slug novo e não vai para missing', async () => {
    const id = await addModel(ds, { categoryId: cat, slug: 'anel-novo' })
    await alias('anel-velho', id)
    const out = await bySlugs.execute(['anel-velho', 'nada'])
    expect(out.items.map((i) => i.slug)).toEqual(['anel-novo'])
    expect(out.renamed).toEqual({ 'anel-velho': 'anel-novo' })
    expect(out.missing).toEqual(['nada'])
  })

  it('by-slugs: pedir o slug antigo e o novo não duplica a peça', async () => {
    const id = await addModel(ds, { categoryId: cat, slug: 'anel-novo' })
    await alias('anel-velho', id)
    const out = await bySlugs.execute(['anel-novo', 'anel-velho'])
    expect(out.items).toHaveLength(1)
    expect(out.missing).toEqual([])
  })

  it('by-slugs: alias de peça que saiu do catálogo continua em missing', async () => {
    const id = await addModel(ds, {
      categoryId: cat,
      slug: 'anel-novo',
      publishedAt: null
    })
    await alias('anel-velho', id)
    const out = await bySlugs.execute(['anel-velho'])
    expect(out.items).toEqual([])
    expect(out.missing).toEqual(['anel-velho'])
    expect(out.renamed).toEqual({})
  })

  it('o slug vivo tem prioridade sobre um alias igual de outro modelo', async () => {
    const velho = await addModel(ds, { categoryId: cat, slug: 'anel-x' })
    const vivo = await addModel(ds, { categoryId: cat, slug: 'anel-vivo' })
    await alias('anel-vivo', velho)
    const out = await bySlugs.execute(['anel-vivo'])
    expect(out.items.map((i) => i.slug)).toEqual(['anel-vivo'])
    expect(vivo).toBeDefined()
  })

  it('página do item: slug antigo resolve para o modelo com o slug canônico', async () => {
    const id = await addModel(ds, { categoryId: cat, slug: 'anel-novo' })
    await alias('anel-velho', id)
    expect((await getOne.execute('anel-velho')).slug).toBe('anel-novo')
  })
})
