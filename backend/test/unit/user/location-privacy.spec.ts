import { GetActiveCampaignUseCase } from '@/modules/campaign/application/use-cases/get-active-campaign.use-case'
import { HeaderMode } from '@/modules/campaign/domain/campaign.types'
import { Campaign } from '@/modules/campaign/domain/entities/campaign.entity'
import { PublicCampaignController } from '@/modules/campaign/presentation/public-campaign.controller'
import 'reflect-metadata'
import { randomUUID } from 'crypto'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import type { DataSource } from 'typeorm'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogBySlugsUseCase } from '@/modules/catalog/application/use-cases/list-catalog-by-slugs.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { ListFeaturedCatalogUseCase } from '@/modules/catalog/application/use-cases/list-featured-catalog.use-case'
import { ListPublicCategoriesUseCase } from '@/modules/catalog/application/use-cases/list-public-categories.use-case'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { GetRegionStockUseCase } from '@/modules/catalog/application/use-cases/get-region-stock.use-case'
import { PublicCatalogRegionController } from '@/modules/catalog/presentation/public-catalog-region.controller'
import { PublicCatalogController } from '@/modules/catalog/presentation/public-catalog.controller'
import { PublicCategoriesController } from '@/modules/catalog/presentation/public-categories.controller'
import { PublicResellerCatalogController } from '@/modules/reseller-catalog/presentation/public-reseller-catalog.controller'
import { InventoryProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory-product.typeorm.entity'
import { InventoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/inventory/inventory.typeorm.entity'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { PublicSiteSettingsController } from '@/modules/site-settings/presentation/public-site-settings.controller'
import { GetCartQuoteUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-quote.use-case'
import { PublicCartQuoteController } from '@/modules/cart-rule/presentation/public-cart-quote.controller'
import { CreateOrderUseCase } from '@/modules/order/application/use-cases/create-order.use-case'
import { PublicOrderController } from '@/modules/order/presentation/public-order.controller'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { redactUserLocation } from '@/modules/user/application/user-location-privacy'
import { UserController } from '@/modules/user/presentation/user.controller'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import {
  addCategory,
  addModel,
  makeCatalogDataSource
} from '../catalog/catalog-db'
import { makeUser } from '../helpers/stock-fixtures'
import { makeCustomer, makeOrder, SETTINGS } from '../order/order-fixtures'
import { makeDomainUser } from './user-fixtures'
import { noPromotionPricing } from '../catalog/no-promotions'

/** Chaves que nenhuma rota pública pode devolver (localização/endereço da revendedora). */
const FORBIDDEN_KEYS = [
  'address',
  'residence',
  'street',
  'neighborhood',
  'postalCode',
  'cep',
  'lat',
  'lng',
  'latitude',
  'longitude',
  'lastOrderAt',
  'last_order_at',
  'ordersOptIn',
  'orders_opt_in'
]
const LOCATION_KEYS = ['lat', 'lng', 'ordersOptIn', 'lastOrderAt']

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

const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (name.endsWith('.controller.ts')) out.push(full)
  }
  return out
}

describe('privacidade da localização da revendedora', () => {
  describe('rotas públicas (/public/v1/*)', () => {
    // Fixture com valores que jamais podem aparecer em JSON público
    const SECRET = {
      street: 'Rua Segredo Fixture',
      lat: -23.12345,
      lng: -46.54321
    }
    let ds: DataSource
    let catalog: PublicCatalogController
    let categories: PublicCategoriesController
    let resellerCatalog: PublicResellerCatalogController
    const CODE = 'abcdefgh2345'

    beforeAll(async () => {
      ds = await makeCatalogDataSource([
        UserTypeOrmEntity,
        InventoryTypeOrmEntity,
        InventoryProductTypeOrmEntity
      ])
      const repo = new CatalogTypeOrmQueryRepository(ds)
      catalog = new PublicCatalogController(
        new ListCatalogUseCase(repo, noPromotionPricing as never),
        new ListFeaturedCatalogUseCase(repo, noPromotionPricing as never),
        new GetCatalogItemUseCase(repo, noPromotionPricing as never),
        new ListCatalogBySlugsUseCase(repo, noPromotionPricing as never)
      )
      categories = new PublicCategoriesController(
        new ListPublicCategoriesUseCase(repo)
      )
      const owner = randomUUID()
      await ds.getRepository(UserTypeOrmEntity).insert({
        id: owner,
        name: 'Revendedora',
        surname: 'Fixture',
        phone: '11999999999',
        email: 'fixture@preciosas.test',
        passwordHash: 'x',
        role: Role.RESELLER,
        residence: `${SECRET.street}, 1 - Centro, Cidade - SP, 01001000, Brasil`,
        status: UserStatus.ACTIVE,
        ordersOptIn: true,
        lat: SECRET.lat,
        lng: SECRET.lng,
        lastOrderAt: new Date('2026-01-01T00:00:00Z')
      } as never)
      const cat = await addCategory(ds, 'Brincos')
      await addModel(ds, {
        categoryId: cat,
        slug: 'brinco-um',
        featured: true,
        units: [ProductStatus.IN_STOCK, ProductStatus.ASSIGNED]
      })
      await ds
        .getRepository(InventoryTypeOrmEntity)
        .insert({ resellerId: owner })
      const held = await ds
        .getRepository(ProductTypeOrmEntity)
        .findOneByOrFail({ status: ProductStatus.ASSIGNED })
      await ds
        .getRepository(InventoryProductTypeOrmEntity)
        .insert({ resellerId: owner, productId: held.id })
      resellerCatalog = new PublicResellerCatalogController(
        {
          findActiveOwner: async () => ({
            resellerId: owner,
            firstName: 'Revendedora',
            phone: '11999999999'
          })
        } as never,
        new ListCatalogUseCase(repo, noPromotionPricing as never),
        new GetCatalogItemUseCase(repo, noPromotionPricing as never),
        new ListPublicCategoriesUseCase(repo)
      )
    })
    afterAll(async () => {
      await ds.destroy()
    })

    const siteSettings = async () => {
      // O caso de uso devolve a entidade inteira; o controller escolhe as chaves
      const controller = new PublicSiteSettingsController({
        execute: async () => ({
          adminWhatsapp: '5511900000000',
          radiusKm: 30,
          tieBandKm: 1,
          instagramUrl: 'https://www.instagram.com/x/',
          businessName: 'Marca',
          lat: SECRET.lat,
          lng: SECRET.lng
        })
      } as never)
      return controller.get()
    }

    /** Pedido roteado para a revendedora da fixture: só code, waUrl e assignedTo saem. */
    const orderResponse = async () => {
      const controller = new PublicOrderController(
        new CreateOrderUseCase(
          { findByCognitoSub: async () => makeCustomer() } as never,
          { get: async () => SETTINGS } as never,
          {
            findModelsBySlugs: async () => [
              { slug: 'brinco-um', modelId: 'model-1', name: 'Brinco' }
            ],
            routeAndCreate: async () => ({
              order: makeOrder({ distanceKm: 3.7 }),
              reused: false,
              resellerPhone: '11999999999'
            })
          } as never,
          {
            quoteCart: async () => ({
              lines: [
                {
                  productModelId: 'model-1',
                  quantity: 1,
                  unitPrice: '10.00',
                  discountCents: 0
                }
              ],
              unavailable: [],
              applied: [],
              hints: []
            })
          } as never,
          {} as never
        ),
        {} as never
      )
      return controller.create(
        { items: [{ slug: 'brinco-um', quantity: 1 }] },
        { sub: 'sub-1' }
      )
    }

    /** Cotação do carrinho: só linhas, regras e totais (nada de revendedora). */
    const quoteResponse = async () => {
      const controller = new PublicCartQuoteController(
        new GetCartQuoteUseCase(
          { findByCognitoSub: async () => makeCustomer() } as never,
          {
            findModelsBySlugs: async () => [
              { slug: 'brinco-um', modelId: 'model-1', name: 'Brinco' }
            ]
          } as never,
          {
            quoteCart: async () => ({
              lines: [
                {
                  productModelId: 'model-1',
                  quantity: 1,
                  unitPrice: '10.00',
                  basePrice: '10.00',
                  promotionId: null,
                  promotionTargetId: null,
                  discountCents: 100,
                  lineTotal: '9.00'
                }
              ],
              unavailable: [],
              applied: [],
              hints: [],
              subtotal: '10.00',
              total: '9.00'
            })
          } as never
        )
      )
      return controller.quote(
        { items: [{ slug: 'brinco-um', quantity: 1 }] },
        { sub: 'sub-1' }
      )
    }

    /** Estoque na região: só `{ units }`, com a consulta de distância trocada por um número. */
    const regionResponse = async () => {
      const repo = new CatalogTypeOrmQueryRepository(ds)
      const controller = new PublicCatalogRegionController(
        new GetRegionStockUseCase(
          { findByCognitoSub: async () => makeCustomer() } as never,
          { get: async () => SETTINGS } as never,
          {
            findBySlug: (slug: string) => repo.findBySlug(slug),
            regionStock: async () => 3
          } as never
        )
      )
      return controller.regionStock('brinco-um', { sub: 'sub-1' } as never)
    }

    const campaignResponse = async () => {
      const day = new Date('2026-12-07T12:00:00Z')
      const campaign = new Campaign(
        randomUUID() as never,
        'natal',
        'Natal',
        new Date(day.getTime() - 86_400_000),
        new Date(day.getTime() + 86_400_000),
        'natal',
        HeaderMode.TEXT,
        'Natal',
        'Ofertas',
        null,
        null,
        null,
        50,
        50,
        null,
        50,
        50,
        420,
        360,
        null,
        null,
        null,
        null,
        null,
        randomUUID() as never,
        day
      )
      const controller = new PublicCampaignController(
        new GetActiveCampaignUseCase({
          findActive: async () => campaign
        } as never)
      )
      return controller.active()
    }

    const responses = async () => ({
      lista: await catalog.list({ page: 1, limit: 12 }),
      destaques: await catalog.featured({ limit: 8 }),
      detalhe: await catalog.getBySlug('brinco-um'),
      categorias: await categories.list(),
      configuracoes: await siteSettings(),
      order: await orderResponse(),
      cotacao: await quoteResponse(),
      estoqueRegiao: await regionResponse(),
      campanha: await campaignResponse(),
      link: await resellerCatalog.get(CODE),
      linkLista: await resellerCatalog.list(CODE, { page: 1, limit: 12 }),
      linkDetalhe: await resellerCatalog.getBySlug(CODE, 'brinco-um'),
      linkCategorias: await resellerCatalog.categories(CODE)
    })

    it('nenhuma chave de endereço/localização aparece, em nenhum nível', async () => {
      for (const [rota, body] of Object.entries(await responses())) {
        const keys = collectKeys(JSON.parse(JSON.stringify(body)))
        const presentes = FORBIDDEN_KEYS.filter((k) => keys.has(k))
        expect({ rota, presentes }).toEqual({ rota, presentes: [] })
      }
    })

    it('valores da fixture (rua, coordenadas) não aparecem no JSON', async () => {
      const json = JSON.stringify(await responses())
      expect(json).not.toContain(SECRET.street)
      expect(json).not.toContain(String(SECRET.lat))
      expect(json).not.toContain(String(SECRET.lng))
      expect(json).not.toContain('01001000')
    })

    it('as respostas do link não levam telefone nem id da revendedora', async () => {
      const all = await responses()
      const json = JSON.stringify([
        all.link,
        all.linkLista,
        all.linkDetalhe,
        all.linkCategorias
      ])
      expect(json).not.toContain('11999999999')
      expect(json).not.toMatch(/reseller(Id)?"\s*:|phone/i)
    })

    it('todo controller com prefixo public/v1 está coberto por este teste', () => {
      const root = join(__dirname, '../../../src')
      const publicControllers = walk(root)
        .filter((f) =>
          /@Controller\(\s*['"`]public\/v1/.test(readFileSync(f, 'utf8'))
        )
        .map((f) => f.split('/').pop())
        .sort()
      // Rota pública nova? Cubra-a em `responses()` e acrescente o nome aqui.
      // customer-auth.controller.ts só trata sessão/tokens da cliente: nunca devolve dado de
      // revendedora (endereço, coordenadas); seus testes de segurança ficam em test/unit/customer-auth.
      // customer-profile.controller.ts (/me) só devolve os dados da própria cliente logada, nunca
      // os de revendedora; coberto em test/unit/customer-profile (vazamento recursivo).
      // me-favorites / public-favorites só trocam slugs de peças (nunca dado de revendedora);
      // coberto em test/integration/favorite e test/unit/favorite.
      expect(publicControllers).toEqual([
        'customer-auth.controller.ts',
        'customer-profile.controller.ts',
        'me-favorites.controller.ts',
        'public-campaign.controller.ts',
        'public-cart-quote.controller.ts',
        'public-catalog-region.controller.ts',
        'public-catalog.controller.ts',
        'public-categories.controller.ts',
        'public-favorites.controller.ts',
        'public-order.controller.ts',
        'public-reseller-catalog.controller.ts',
        'public-site-settings.controller.ts'
      ])
    })
  })

  describe('rotas internas de usuário', () => {
    const admin = makeUser(Role.ADMIN)
    const a = makeDomainUser(Role.RESELLER, {
      ordersOptIn: true,
      lat: -23.55,
      lng: -46.63,
      lastOrderAt: new Date('2026-01-01T00:00:00Z')
    })
    const b = makeDomainUser(Role.RESELLER, { lat: -22.9, lng: -43.2 })
    const asPayload = (u: typeof a) =>
      ({
        id: u.id,
        email: 'x@preciosas.test',
        role: u.role,
        status: u.status,
        name: 'x'
      }) as ReturnType<typeof makeUser>

    const build = () => {
      const returnUsers = { execute: jest.fn().mockResolvedValue([a, b]) }
      const one = {
        execute: jest
          .fn()
          .mockImplementation(async (id) => (id === a.id ? a : b))
      }
      const page = {
        execute: jest.fn().mockResolvedValue({
          items: [a, b],
          total: 2,
          page: 1,
          limit: 10,
          statusCounts: {}
        })
      }
      const noop = { execute: jest.fn() }
      const logger = { log: jest.fn(), warn: jest.fn() }
      // Ordem do construtor do UserController
      return new UserController(
        page as never,
        noop as never,
        one as never,
        returnUsers as never,
        noop as never,
        noop as never,
        noop as never,
        noop as never,
        noop as never,
        noop as never,
        returnUsers as never,
        noop as never,
        noop as never,
        logger as never
      )
    }

    const json = (v: unknown) => JSON.parse(JSON.stringify(v))
    const hasLocation = (v: unknown) => {
      const keys = collectKeys(json(v))
      return LOCATION_KEYS.filter((k) => keys.has(k))
    }

    it('revendedora B listando usuários vê só a si mesma (nada da A: nem e-mail, telefone ou localização)', async () => {
      const c = build()
      const listed = json(await c.getAll(asPayload(b)))
      expect(listed.map((u: { id: string }) => u.id)).toEqual([b.id])
      // a própria B enxerga os dados dela
      expect(hasLocation(listed)).toEqual([
        'lat',
        'lng',
        'ordersOptIn',
        'lastOrderAt'
      ])
      expect(JSON.stringify(listed)).not.toContain(a.email.getValue())

      const pageOut = json(await c.getPage(asPayload(b), {} as never))
      expect(pageOut.items.map((u: { id: string }) => u.id)).toEqual([b.id])
      expect(pageOut.total).toBe(1)
      expect(JSON.stringify(pageOut)).not.toContain(a.email.getValue())

      const pending = json(await c.getAllPending(asPayload(b)))
      expect(pending.map((u: { id: string }) => u.id)).toEqual([b.id])

      const oneOut = json(await c.getOne(a.id, asPayload(b)))
      for (const k of LOCATION_KEYS) expect(oneOut).not.toHaveProperty(k)
    })

    it('assistente vê as usuárias sem residência, localização e opt-in; o admin vê tudo', async () => {
      const c = build()
      const assistant = makeUser(Role.ASSISTANT)
      const listed = json(await c.getAll(assistant))
      expect(listed).toHaveLength(2)
      for (const u of listed) {
        expect(u).not.toHaveProperty('residence')
        for (const k of LOCATION_KEYS) expect(u).not.toHaveProperty(k)
        // a assistente (só leitura, não aprova cadastros) não vê o e-mail, mas vê o telefone
        expect(u).not.toHaveProperty('email')
        expect(u).toHaveProperty('phone')
      }
      const texto = JSON.stringify(listed)
      for (const alvo of [a, b]) {
        expect(texto).not.toContain(alvo.email.getValue())
      }
      const page = json(await c.getPage(assistant, {} as never))
      expect(page.items).toHaveLength(2)
      for (const u of page.items) expect(u).not.toHaveProperty('residence')

      const adminOut = json(await c.getAll(admin))
      for (const u of adminOut) {
        expect(u).toHaveProperty('residence')
        expect(u).toHaveProperty('email')
        expect(u).toHaveProperty('phone')
      }
    })

    it('assistente vê o próprio e-mail e telefone (das outras só o e-mail some)', () => {
      const assistant = makeDomainUser(Role.ASSISTANT)
      const self = { id: assistant.id, role: Role.ASSISTANT }
      expect(redactUserLocation(assistant, self).email).toBeDefined()
      expect(redactUserLocation(assistant, self).phone).toBeDefined()
      const outra = redactUserLocation(a, self)
      expect(outra.email).toBeUndefined()
      expect(outra.phone).toBeDefined()
      // a entidade original não é alterada
      expect(a.email).toBeDefined()
    })

    it('o próprio usuário vê a localização e o opt-in dele', async () => {
      const c = build()
      const out = json(await c.getOne(a.id, asPayload(a)))
      expect(out).toMatchObject({ lat: -23.55, lng: -46.63, ordersOptIn: true })
    })

    it('admin vê tudo na listagem', async () => {
      const c = build()
      const listed = json(await c.getAll(admin))
      for (const u of listed) {
        for (const k of LOCATION_KEYS) expect(u).toHaveProperty(k)
      }
    })

    it('o JSON de usuário nunca traz o hash da senha', async () => {
      const c = build()
      expect(JSON.stringify(await c.getAll(admin))).not.toContain(
        'passwordHash'
      )
    })
  })
})
