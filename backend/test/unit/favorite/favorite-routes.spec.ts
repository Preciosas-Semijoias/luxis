import { CacheModule } from '@nestjs/cache-manager'
import { ValidationPipe } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { ListCatalogBySlugsUseCase } from '@/modules/catalog/application/use-cases/list-catalog-by-slugs.use-case'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { ListFeaturedCatalogUseCase } from '@/modules/catalog/application/use-cases/list-featured-catalog.use-case'
import { PublicCatalogController } from '@/modules/catalog/presentation/public-catalog.controller'
import { AnonymousFavoriteLimiter } from '@/modules/favorite/application/services/anonymous-favorite-limiter'
import { AddMyFavoriteUseCase } from '@/modules/favorite/application/use-cases/add-my-favorite.use-case'
import { ListMyFavoritesUseCase } from '@/modules/favorite/application/use-cases/list-my-favorites.use-case'
import { MergeFavoritesUseCase } from '@/modules/favorite/application/use-cases/merge-favorites.use-case'
import { RemoveMyFavoriteUseCase } from '@/modules/favorite/application/use-cases/remove-my-favorite.use-case'
import { SetAnonymousFavoriteUseCase } from '@/modules/favorite/application/use-cases/set-anonymous-favorite.use-case'
import { MeFavoritesController } from '@/modules/favorite/presentation/me-favorites.controller'
import { PublicFavoritesController } from '@/modules/favorite/presentation/public-favorites.controller'
import { AuthRateLimiter } from '@/modules/customer-auth/application/services/auth-rate-limiter'
import { CookieOriginGuard } from '@/shared/infra/auth/customer/cookie-origin.guard'
import { CustomerAuthGuard } from '@/shared/infra/auth/customer/customer-auth.guard'
import { AppConfigService } from '@/shared/config/app-config.service'
import { COGNITO_PORT } from '@/shared/infra/cognito/cognito.port'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'

const V = '3f2b8c1e-5a4d-4c6b-9e1f-2a7d8b9c0e11'

describe('favoritos: rotas HTTP', () => {
  let app: NestFastifyApplication
  const setAnonymous = { execute: jest.fn(async () => undefined) }
  const bySlugs = {
    execute: jest.fn(async () => ({ items: [], missing: ['x'] }))
  }
  const getItem = { execute: jest.fn(async () => ({ slug: 'um' })) }
  const merge = { execute: jest.fn(async () => ({ slugs: [] })) }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [
        CacheModule.register(),
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1000 }])
      ],
      controllers: [
        PublicFavoritesController,
        MeFavoritesController,
        PublicCatalogController
      ],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: SetAnonymousFavoriteUseCase, useValue: setAnonymous },
        { provide: ListCatalogBySlugsUseCase, useValue: bySlugs },
        { provide: GetCatalogItemUseCase, useValue: getItem },
        { provide: ListCatalogUseCase, useValue: {} },
        { provide: ListFeaturedCatalogUseCase, useValue: {} },
        { provide: ListMyFavoritesUseCase, useValue: {} },
        { provide: AddMyFavoriteUseCase, useValue: {} },
        { provide: RemoveMyFavoriteUseCase, useValue: {} },
        { provide: MergeFavoritesUseCase, useValue: merge },
        {
          provide: ClientIpService,
          useValue: { resolve: () => '203.0.113.7' }
        },
        { provide: AuthRateLimiter, useValue: new AuthRateLimiter() },
        AnonymousFavoriteLimiter,
        CustomerAuthGuard,
        {
          provide: COGNITO_PORT,
          useValue: {
            verifyAccessToken: async () => {
              throw new Error('invalid')
            }
          }
        },
        { provide: CookieOriginGuard, useValue: { canActivate: () => true } },
        { provide: AppConfigService, useValue: {} }
      ]
    }).compile()
    app = mod.createNestApplication<NestFastifyApplication>(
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
  afterAll(() => app.close())

  const send = (
    method: 'PUT' | 'DELETE' | 'POST' | 'GET',
    url: string,
    payload?: unknown
  ) => app.inject({ method, url, payload: payload as never })

  it('anônimo: PUT e DELETE respondem 204 sem corpo; visitorId inválido ou campo extra é 400', async () => {
    const put = await send(
      'PUT',
      '/public/v1/catalog/brinco-um/anonymous-favorite',
      { visitorId: V }
    )
    expect([put.statusCode, put.body]).toEqual([204, ''])
    expect(
      (
        await send(
          'DELETE',
          '/public/v1/catalog/brinco-um/anonymous-favorite',
          { visitorId: V }
        )
      ).statusCode
    ).toBe(204)
    expect(setAnonymous.execute).toHaveBeenCalledWith('brinco-um', V, true)
    expect(setAnonymous.execute).toHaveBeenCalledWith('brinco-um', V, false)
    for (const bad of [
      { visitorId: 'x' },
      {},
      { visitorId: V, ip: '1.1.1.1' }
    ]) {
      expect(
        (
          await send(
            'PUT',
            '/public/v1/catalog/brinco-um/anonymous-favorite',
            bad
          )
        ).statusCode
      ).toBe(400)
    }
    expect(
      (
        await send('PUT', '/public/v1/catalog/BAD_SLUG/anonymous-favorite', {
          visitorId: V
        })
      ).statusCode
    ).toBe(400)
  })

  it('/me/favorites exige sessão (401 em todas as rotas)', async () => {
    for (const [m, u] of [
      ['GET', '/public/v1/me/favorites'],
      ['PUT', '/public/v1/me/favorites/brinco-um'],
      ['DELETE', '/public/v1/me/favorites/brinco-um'],
      ['POST', '/public/v1/me/favorites/merge']
    ] as const) {
      expect([
        m,
        u,
        (await send(m, u, m === 'POST' ? { slugs: [] } : undefined)).statusCode
      ]).toEqual([m, u, 401])
    }
    expect(merge.execute).not.toHaveBeenCalled()
  })

  it('by-slugs não é engolida por :slug e tem cache público; :slug continua funcionando', async () => {
    const r = await send('GET', '/public/v1/catalog/by-slugs?slugs=a-b,c')
    expect(r.statusCode).toBe(200)
    expect(bySlugs.execute).toHaveBeenCalledWith(['a-b', 'c'])
    expect(r.headers['cache-control']).toContain('public')
    expect((await send('GET', '/public/v1/catalog/by-slugs')).statusCode).toBe(
      400
    )
    const item = await send('GET', '/public/v1/catalog/um')
    expect(item.json()).toEqual({ slug: 'um' })
  })
})

describe('favoritos: throttle por IP no contador anônimo', () => {
  it('31ª chamada no minuto vira 429', async () => {
    const mod = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1000 }])],
      controllers: [PublicFavoritesController],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        {
          provide: SetAnonymousFavoriteUseCase,
          useValue: { execute: async () => undefined }
        },
        {
          provide: ClientIpService,
          useValue: { resolve: () => '203.0.113.8' }
        },
        { provide: AuthRateLimiter, useValue: new AuthRateLimiter() },
        AnonymousFavoriteLimiter
      ]
    }).compile()
    const app = mod.createNestApplication<NestFastifyApplication>(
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
    const codes: number[] = []
    for (let i = 0; i < 31; i++) {
      const r = await app.inject({
        method: 'PUT',
        url: '/public/v1/catalog/brinco-um/anonymous-favorite',
        payload: { visitorId: V }
      })
      codes.push(r.statusCode)
    }
    await app.close()
    expect(codes.slice(0, 30).every((c) => c === 204)).toBe(true)
    expect(codes[30]).toBe(429)
  })
})
