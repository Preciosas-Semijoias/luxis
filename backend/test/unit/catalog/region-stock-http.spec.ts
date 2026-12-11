// O harness vem primeiro: ele troca o ConfigModule real por um simulado.
import { makeConfig } from '../customer-auth/harness'
import { HttpAdapterHost } from '@nestjs/core'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import fastifyCookie from '@fastify/cookie'
import { Test } from '@nestjs/testing'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { APP_GUARD } from '@nestjs/core'
import { GetRegionStockUseCase } from '@/modules/catalog/application/use-cases/get-region-stock.use-case'
import { CATALOG_QUERY_REPOSITORY } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { PublicCatalogRegionController } from '@/modules/catalog/presentation/public-catalog-region.controller'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { COGNITO_PORT } from '@/shared/infra/cognito/cognito.port'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { makeCustomer } from '../order/order-fixtures'

describe('GET /public/v1/catalog/:slug/region-stock', () => {
  let app: NestFastifyApplication
  let cognito: FakeCognitoAdapter
  let withCoords = true
  const regionStock = jest.fn().mockResolvedValue(4)

  beforeAll(async () => {
    const config = makeConfig({ env: 'production' })
    ;(globalThis as any).__customerAuthTestConfig = config
    cognito = new FakeCognitoAdapter()
    const moduleRef = await Test.createTestingModule({
      imports: [
        CustomerAuthModule,
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100_000 }])
      ],
      controllers: [PublicCatalogRegionController],
      providers: [
        GetRegionStockUseCase,
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        {
          provide: CATALOG_QUERY_REPOSITORY,
          useValue: {
            findBySlug: async (slug: string) =>
              slug === 'brinco' ? { modelId: 'm1', slug } : null,
            regionStock
          }
        },
        {
          provide: 'CustomerRepository',
          useValue: {
            findByCognitoSub: async () =>
              withCoords
                ? makeCustomer()
                : makeCustomer({ lat: null, lng: null })
          }
        },
        {
          provide: 'SiteSettingsRepository',
          useValue: { get: async () => ({ radiusKm: 30 }) }
        }
      ]
    })
      .overrideProvider(COGNITO_PORT)
      .useValue(cognito)
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter({ trustProxy: true })
    )
    await app.register(fastifyCookie as never)
    app.useGlobalFilters(
      new GlobalExceptionFilter(config as never, app.get(HttpAdapterHost))
    )
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
  })
  afterAll(() => app.close())
  beforeEach(() => {
    withCoords = true
    jest.clearAllMocks()
  })

  const get = (url: string, headers: Record<string, string> = {}) =>
    app.inject({ method: 'GET', url, headers })
  const bearer = () => ({
    authorization: `Bearer ${cognito.issueAccessToken('sub-1', 'c@example.com')}`
  })

  it('sem login: 401 e nada é consultado', async () => {
    const res = await get('/public/v1/catalog/brinco/region-stock')
    expect(res.statusCode).toBe(401)
    expect(regionStock).not.toHaveBeenCalled()
  })

  it('cliente logada com coordenadas: { units } e nada mais, sem cache compartilhado', async () => {
    const res = await get('/public/v1/catalog/brinco/region-stock', bearer())
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body)).toEqual({ units: 4 })
    expect(String(res.headers['cache-control'])).toMatch(/private|no-store/)
    expect(res.body).not.toMatch(/name|reseller|lat|lng|phone/i)
  })

  it('sem coordenadas: { units: 0 }', async () => {
    withCoords = false
    const res = await get('/public/v1/catalog/brinco/region-stock', bearer())
    expect(JSON.parse(res.body)).toEqual({ units: 0 })
  })

  it('peça fora do catálogo: 404', async () => {
    const res = await get('/public/v1/catalog/nada/region-stock', bearer())
    expect(res.statusCode).toBe(404)
  })
})
