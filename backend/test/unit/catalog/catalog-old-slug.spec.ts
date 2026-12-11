import 'reflect-metadata'
import { randomUUID } from 'crypto'
import type { DataSource } from 'typeorm'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { ProductModelMergeTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity'
import { addCategory, addModel, makeCatalogDataSource } from './catalog-db'
import { noPromotionPricing } from './no-promotions'

describe('catálogo público: slug antigo de modelo unido', () => {
  let ds: DataSource
  let getOne: GetCatalogItemUseCase
  let cat: string

  const merged = (oldSlug: string, keptId: string) =>
    ds.getRepository(ProductModelMergeTypeOrmEntity).insert({
      oldId: randomUUID(),
      oldSlug,
      keptId,
      overflowImageUrls: []
    } as never)

  beforeEach(async () => {
    ds = await makeCatalogDataSource()
    getOne = new GetCatalogItemUseCase(
      new CatalogTypeOrmQueryRepository(ds),
      noPromotionPricing as never
    )
    cat = await addCategory(ds, 'Anéis')
  })
  afterEach(async () => {
    await ds.destroy()
  })

  it('slug antigo leva ao modelo que sobrou, com o slug canônico no corpo', async () => {
    const kept = await addModel(ds, { categoryId: cat, slug: 'anel' })
    await merged('anel-2', kept)
    const item = await getOne.execute('anel-2')
    expect(item.slug).toBe('anel')
  })

  it('o slug vigente continua funcionando', async () => {
    await addModel(ds, { categoryId: cat, slug: 'anel' })
    expect((await getOne.execute('anel')).slug).toBe('anel')
  })

  it('slug antigo cujo sobrevivente não está visível dá 404', async () => {
    const kept = await addModel(ds, {
      categoryId: cat,
      slug: 'anel',
      publishedAt: null
    })
    await merged('anel-2', kept)
    await expect(getOne.execute('anel-2')).rejects.toMatchObject({
      status: 404
    })
  })

  it('slug desconhecido dá 404', async () => {
    await expect(getOne.execute('nada')).rejects.toMatchObject({ status: 404 })
  })

  it('slug vivo tem prioridade sobre um slug antigo igual', async () => {
    const kept = await addModel(ds, { categoryId: cat, slug: 'anel' })
    await addModel(ds, { categoryId: cat, slug: 'colar' })
    await merged('colar', kept)
    expect((await getOne.execute('colar')).slug).toBe('colar')
  })
})

describe('catálogo: preços por id de modelo', () => {
  let ds: DataSource
  let repo: CatalogTypeOrmQueryRepository
  let cat: string

  beforeEach(async () => {
    ds = await makeCatalogDataSource()
    repo = new CatalogTypeOrmQueryRepository(ds)
    cat = await addCategory(ds, 'Anéis')
  })
  afterEach(async () => {
    await ds.destroy()
  })

  it('findVisibleByModelIds devolve só modelos visíveis', async () => {
    const ok = await addModel(ds, {
      categoryId: cat,
      slug: 'a',
      price: '10.00'
    })
    const draft = await addModel(ds, {
      categoryId: cat,
      slug: 'b',
      publishedAt: null
    })
    const noStock = await addModel(ds, {
      categoryId: cat,
      slug: 'c',
      units: []
    })
    const rows = await repo.findVisibleByModelIds([ok, draft, noStock])
    expect(rows).toEqual([
      {
        modelId: ok,
        categoryId: cat,
        suggestedPrice: expect.stringMatching(/^10(\.00)?$/)
      }
    ])
    expect(await repo.findVisibleByModelIds([])).toEqual([])
  })

  it('findPricesByModelIds ignora visibilidade', async () => {
    const draft = await addModel(ds, {
      categoryId: cat,
      slug: 'b',
      price: '20.00',
      publishedAt: null
    })
    expect(await repo.findPricesByModelIds([draft, randomUUID()])).toEqual([
      {
        modelId: draft,
        categoryId: cat,
        suggestedPrice: expect.stringMatching(/^20(\.00)?$/)
      }
    ])
  })
})
