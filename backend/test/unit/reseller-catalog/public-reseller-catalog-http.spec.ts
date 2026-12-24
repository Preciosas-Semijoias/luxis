import 'reflect-metadata'
import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { CacheModule } from '@nestjs/cache-manager'
import { ValidationPipe } from '@nestjs/common'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import type { DataSource } from 'typeorm'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogBySlugsUseCase } from '@/modules/catalog/application/use-cases/list-catalog-by-slugs.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { ListFeaturedCatalogUseCase } from '@/modules/catalog/application/use-cases/list-featured-catalog.use-case'
import { ListPublicCategoriesUseCase } from '@/modules/catalog/application/use-cases/list-public-categories.use-case'
import { CATALOG_QUERY_REPOSITORY } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { PublicCatalogController } from '@/modules/catalog/presentation/public-catalog.controller'
import { PublicCategoriesController } from '@/modules/catalog/presentation/public-categories.controller'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { RESELLER_CATALOG_REPOSITORY } from '@/modules/reseller-catalog/domain/reseller-catalog.repository'
import { PublicResellerCatalogController } from '@/modules/reseller-catalog/presentation/public-reseller-catalog.controller'
import { IS_PUBLIC_KEY } from '@/shared/infra/auth/decorators/public.decorator'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ProductModelSlugHistoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-slug-history.typeorm.entity'
import {
  addCategory,
  addModel,
  makeCatalogDataSource
} from '../catalog/catalog-db'
import { noPromotionPricing } from '../catalog/no-promotions'

const CODE = 'abcdefgh2345'
const UNKNOWN = 'zzzzzzzz9999'
const BASE = '/public/v1/reseller-catalogs'

describe('GET /public/v1/reseller-catalogs/:code', () => {
  let app: NestFastifyApplication
  let ds: DataSource
  const owner = randomUUID() as UUID
  const other = randomUUID() as UUID
  // Código desativado, revendedora inativa e código inexistente dão o mesmo null.
  const findActiveOwner = jest.fn(async (code: string) =>
    code === CODE
      ? { resellerId: owner, firstName: 'Ana', phone: '11912345678' }
      : null
  )

  /** Cria o modelo e coloca as unidades no estoque de `reseller`. */
  const stocked = async (
    reseller: UUID,
    o: Parameters<typeof addModel>[1]
  ): Promise<string> => {
    const id = await addModel(ds, { units: [ProductStatus.ASSIGNED], ...o })
    const units = await ds
      .getRepository(ProductTypeOrmEntity)
      .find({ where: { modelId: id as UUID } })
    for (const unit of units)
      await ds
        .getRepository(InventoryProductTypeOrmEntity)
        .insert({ resellerId: reseller, productId: unit.id as UUID })
    return id
  }

  beforeAll(async () => {
    ds = await makeCatalogDataSource([
      InventoryTypeOrmEntity,
      InventoryProductTypeOrmEntity
    ])
    for (const resellerId of [owner, other])
      await ds.getRepository(InventoryTypeOrmEntity).insert({ resellerId })

    const rings = await addCategory(ds, 'Anéis')
    const necklaces = await addCategory(ds, 'Colares')
    const mine = await stocked(owner, { categoryId: rings, slug: 'meu-anel' })
    await ds
      .getRepository(ProductModelSlugHistoryTypeOrmEntity)
      .insert({ slug: 'anel-velho', productModelId: mine as UUID } as never)
    const theirs = await stocked(other, {
      categoryId: necklaces,
      slug: 'colar-da-outra'
    })
    await ds
      .getRepository(ProductModelSlugHistoryTypeOrmEntity)
      .insert({ slug: 'colar-velho', productModelId: theirs as UUID } as never)
    await addModel(ds, { categoryId: necklaces, slug: 'em-estoque' })
    await stocked(owner, {
      categoryId: necklaces,
      slug: 'vendido',
      units: [ProductStatus.SOLD]
    })
    // Visível no geral pela unidade da outra; a dela já foi vendida.
    const soldMine = await stocked(owner, {
      categoryId: necklaces,
      slug: 'vendido-meu',
      units: [ProductStatus.SOLD]
    })
    const unit = randomUUID() as UUID
    await ds.getRepository(ProductTypeOrmEntity).insert({
      id: unit,
      serialNumber: 'SN-OUTRA',
      modelId: soldMine,
      batchId: randomUUID(),
      unitCost: '1.00',
      salePrice: '2.00',
      status: ProductStatus.ASSIGNED
    } as never)
    await ds
      .getRepository(InventoryProductTypeOrmEntity)
      .insert({ resellerId: other, productId: unit })
    await stocked(owner, {
      categoryId: necklaces,
      slug: 'sem-foto',
      images: 0
    })
    await stocked(owner, {
      categoryId: necklaces,
      slug: 'nao-publicado',
      publishedAt: null
    })

    const moduleRef = await Test.createTestingModule({
      imports: [CacheModule.register({ ttl: 60_000 })],
      controllers: [
        PublicCatalogController,
        PublicCategoriesController,
        PublicResellerCatalogController
      ],
      providers: [
        ListCatalogUseCase,
        ListFeaturedCatalogUseCase,
        ListCatalogBySlugsUseCase,
        GetCatalogItemUseCase,
        ListPublicCategoriesUseCase,
        {
          provide: CATALOG_QUERY_REPOSITORY,
          useValue: new CatalogTypeOrmQueryRepository(ds)
        },
        { provide: PRICING_SERVICE, useValue: noPromotionPricing },
        {
          provide: RESELLER_CATALOG_REPOSITORY,
          useValue: { findActiveOwner }
        }
      ]
    }).compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter()
    )
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true
      })
    )
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
  })
  afterAll(async () => {
    await app?.close()
    await ds?.destroy()
  })
  beforeEach(() => findActiveOwner.mockClear())

  const get = async (url: string) => {
    const res = await app.inject({ method: 'GET', url })
    return {
      status: res.statusCode,
      body: JSON.parse(res.body),
      cache: res.headers['cache-control']
    }
  }
  const slugs = (body: { items: { slug: string }[] }) =>
    body.items.map((i) => i.slug).sort()
  const routes = (code: string) =>
    ['', '/items', '/items/meu-anel', '/categories'].map(
      (path) => `${BASE}/${code}${path}`
    )

  it('é público, com tag public, e não usa o interceptor de cache', () => {
    const controller = PublicResellerCatalogController
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, controller)).toBe(true)
    expect(Reflect.getMetadata('swagger/apiUseTags', controller)).toEqual([
      'public'
    ])
    expect(Reflect.getMetadata('__interceptors__', controller)).toBeUndefined()
  })

  it('todas as rotas respondem com Cache-Control private, no-store', async () => {
    for (const url of routes(CODE)) {
      const res = await get(url)
      expect(res.status).toBe(200)
      expect(res.cache).toBe('private, no-store')
    }
  })

  it('lista só o que está ASSIGNED com a dona; fora: de outra, IN_STOCK, SOLD, sem foto, não publicado', async () => {
    const res = await get(`${BASE}/${CODE}/items`)
    expect(slugs(res.body)).toEqual(['meu-anel'])
    expect(res.body.total).toBe(1)
  })

  it('por slug, por slug antigo e categorias respeitam o escopo', async () => {
    for (const slug of ['meu-anel', 'anel-velho']) {
      const res = await get(`${BASE}/${CODE}/items/${slug}`)
      expect(res.body.slug).toBe('meu-anel')
    }
    for (const slug of ['colar-da-outra', 'colar-velho', 'vendido-meu']) {
      const res = await get(`${BASE}/${CODE}/items/${slug}`)
      expect(res.status).toBe(404)
    }
    const categories = await get(`${BASE}/${CODE}/categories`)
    expect(categories.body.map((c: { name: string }) => c.name)).toEqual([
      'Anéis'
    ])
  })

  it('código inexistente, desativado ou malformado: 404 (malformado sem chamar o repositório)', async () => {
    const bodies: unknown[] = []
    for (const url of routes(UNKNOWN)) {
      const res = await get(url)
      expect(res.status).toBe(404)
      bodies.push(res.body)
    }
    for (const body of bodies) expect(body).toEqual(bodies[0])
    expect(findActiveOwner).toHaveBeenCalledTimes(4)

    findActiveOwner.mockClear()
    for (const bad of ['ABCDEFGH2345', 'abc', 'a'.repeat(99)])
      for (const url of routes(bad)) expect((await get(url)).status).toBe(404)
    // Parâmetro acima de 100 caracteres: o roteador do Fastify recusa antes.
    for (const url of routes('a'.repeat(5000)))
      expect((await get(url)).status).toBe(414)
    expect(findActiveOwner).not.toHaveBeenCalled()
  })

  it('a resposta tem exatamente as chaves do catálogo geral; /:code tem só resellerName', async () => {
    expect((await get(`${BASE}/${CODE}`)).body).toEqual({ resellerName: 'Ana' })

    const scoped = (await get(`${BASE}/${CODE}/items`)).body
    const general = (await get('/public/v1/catalog')).body
    expect(Object.keys(scoped)).toEqual(Object.keys(general))
    const same = general.items.find(
      (i: { slug: string }) => i.slug === 'meu-anel'
    )
    expect(scoped.items[0]).toEqual(same)
    expect((await get(`${BASE}/${CODE}/items/meu-anel`)).body).toEqual(same)
  })

  it('as rotas gerais continuam listando tudo', async () => {
    const res = await get('/public/v1/catalog?limit=48')
    expect(slugs(res.body)).toEqual([
      'colar-da-outra',
      'em-estoque',
      'meu-anel',
      'vendido-meu'
    ])
    const categories = await get('/public/v1/categories')
    expect(categories.body.map((c: { name: string }) => c.name)).toEqual([
      'Anéis',
      'Colares'
    ])
  })
})
