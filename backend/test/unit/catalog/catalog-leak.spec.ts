import 'reflect-metadata'
import type { DataSource } from 'typeorm'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogBySlugsUseCase } from '@/modules/catalog/application/use-cases/list-catalog-by-slugs.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { ListFeaturedCatalogUseCase } from '@/modules/catalog/application/use-cases/list-featured-catalog.use-case'
import { ListPublicCategoriesUseCase } from '@/modules/catalog/application/use-cases/list-public-categories.use-case'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { PublicCatalogController } from '@/modules/catalog/presentation/public-catalog.controller'
import { PublicCategoriesController } from '@/modules/catalog/presentation/public-categories.controller'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import {
  SENSITIVE,
  addCategory,
  addModel,
  makeCatalogDataSource
} from './catalog-db'
import { noPromotionPricing } from './no-promotions'

/** R7: nenhuma resposta pública pode carregar dado interno. */
const FORBIDDEN_KEYS = [
  'serial',
  'serialNumber',
  'cost',
  'purchasePrice',
  'unitCost',
  'quantity',
  'stock',
  'owner',
  'ownerId',
  'reseller',
  'resellerId',
  'supplier',
  'batch',
  'address',
  'lat',
  'lng',
  'cpf',
  'email',
  'phone'
]

const ITEM_KEYS = [
  'available',
  'category',
  'description',
  'featured',
  'images',
  'name',
  'price',
  'promotion',
  'slug'
]

const collectKeys = (value: unknown, acc = new Set<string>()): Set<string> => {
  if (Array.isArray(value)) {
    for (const v of value) collectKeys(v, acc)
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      acc.add(k)
      collectKeys(v, acc)
    }
  }
  return acc
}

describe('catálogo público: vazamento (R7)', () => {
  let ds: DataSource
  let controller: PublicCatalogController
  let categoriesController: PublicCategoriesController

  beforeAll(async () => {
    ds = await makeCatalogDataSource()
    const repo = new CatalogTypeOrmQueryRepository(ds)
    controller = new PublicCatalogController(
      new ListCatalogUseCase(repo, noPromotionPricing as never),
      new ListFeaturedCatalogUseCase(repo, noPromotionPricing as never),
      new GetCatalogItemUseCase(repo, noPromotionPricing as never),
      new ListCatalogBySlugsUseCase(repo, noPromotionPricing as never)
    )
    categoriesController = new PublicCategoriesController(
      new ListPublicCategoriesUseCase(repo)
    )
    const cat = await addCategory(ds, 'Brincos')
    await addModel(ds, {
      categoryId: cat,
      slug: 'brinco-um',
      featured: true,
      images: 2,
      units: [ProductStatus.IN_STOCK, ProductStatus.ASSIGNED]
    })
  })
  afterAll(async () => {
    await ds.destroy()
  })

  const responses = async () => ({
    lista: await controller.list({ page: 1, limit: 12 }),
    destaques: await controller.featured({ limit: 8 }),
    detalhe: await controller.getBySlug('brinco-um'),
    categorias: await categoriesController.list()
  })

  it('nenhuma chave proibida aparece, em nenhum nível', async () => {
    for (const [rota, body] of Object.entries(await responses())) {
      const keys = collectKeys(JSON.parse(JSON.stringify(body)))
      const presentes = FORBIDDEN_KEYS.filter((k) => keys.has(k))
      expect({ rota, presentes }).toEqual({ rota, presentes: [] })
    }
  })

  it('valores sensíveis da fixture não aparecem em lugar nenhum do JSON', async () => {
    const json = JSON.stringify(await responses())
    expect(json).not.toContain(SENSITIVE.serial)
    expect(json).not.toContain(SENSITIVE.unitCost)
    expect(json).not.toContain(SENSITIVE.salePrice)
    expect(json).not.toContain(SENSITIVE.batchId)
  })

  it('o item público tem exatamente as chaves da lista branca', async () => {
    const { lista, destaques, detalhe } = await responses()
    for (const item of [lista.items[0], destaques[0], detalhe]) {
      expect(Object.keys(item).sort()).toEqual(ITEM_KEYS)
      expect(Object.keys(item.category).sort()).toEqual(['id', 'name'])
      for (const img of item.images) {
        expect(Object.keys(img).sort()).toEqual([
          'alt',
          'focusX',
          'focusY',
          'url'
        ])
      }
    }
    expect(Object.keys(lista).sort()).toEqual([
      'items',
      'limit',
      'page',
      'total'
    ])
  })

  it('disponibilidade é booleana, sem quantidade; preço é string decimal', async () => {
    const { detalhe } = await responses()
    expect(detalhe.available).toBe(true)
    expect(detalhe.price).toBe('89.90')
  })

  it('categorias expõem só id e nome', async () => {
    const { categorias } = await responses()
    expect(categorias).toHaveLength(1)
    expect(Object.keys(categorias[0]).sort()).toEqual(['id', 'name'])
  })
})
