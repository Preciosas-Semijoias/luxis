// O harness vem primeiro: ele troca o ConfigModule real (que valida o ambiente) por um simulado.
import {
  INTERNAL_SECRET,
  SITE_ORIGIN,
  makeConfig
} from '../customer-auth/harness'
import fastifyCookie from '@fastify/cookie'
import { ValidationPipe } from '@nestjs/common'
import { APP_GUARD, HttpAdapterHost } from '@nestjs/core'
import { JwtModule } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { randomUUID } from 'crypto'
import { GetCartQuoteUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-quote.use-case'
import { PublicCartQuoteController } from '@/modules/cart-rule/presentation/public-cart-quote.controller'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { ORDER_REPOSITORY } from '@/modules/order/domain/repositories/order.repository'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'
import { AppConfigService } from '@/shared/config/app-config.service'
import { COGNITO_PORT } from '@/shared/infra/cognito/cognito.port'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { makeCustomer } from '../order/order-fixtures'

const MODELS: Record<string, { modelId: string; name: string }> = {
  'brinco-lua': { modelId: 'model-brinco', name: 'Brinco Lua' },
  'anel-sol': { modelId: 'model-anel', name: 'Anel Sol' },
  'colar-mar': { modelId: 'model-colar', name: 'Colar Mar' }
}

describe('POST /public/v1/cart/quote (HTTP)', () => {
  let app: NestFastifyApplication
  let cognito: FakeCognitoAdapter
  const customer = makeCustomer()

  // 'colar-mar' existe mas sem preço: a cotação o recusa
  const quoteCart = jest.fn()
  const orders = {
    findModelsBySlugs: jest
      .fn()
      .mockImplementation(async (slugs: string[]) =>
        slugs.filter((s) => MODELS[s]).map((s) => ({ slug: s, ...MODELS[s] }))
      ),
    routeAndCreate: jest.fn()
  }

  beforeAll(async () => {
    const config = makeConfig({ env: 'production' })
    ;(globalThis as any).__customerAuthTestConfig = config
    cognito = new FakeCognitoAdapter()
    const moduleRef = await Test.createTestingModule({
      imports: [
        CustomerAuthModule,
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100_000 }]),
        PassportModule,
        JwtModule.register({ secret: INTERNAL_SECRET })
      ],
      controllers: [PublicCartQuoteController],
      providers: [
        GetCartQuoteUseCase,
        { provide: AppConfigService, useValue: config },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: ORDER_REPOSITORY, useValue: orders },
        { provide: PRICING_SERVICE, useValue: { quoteCart } },
        {
          provide: 'CustomerRepository',
          useValue: { findByCognitoSub: async () => customer }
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

  const RULE_ID = randomUUID()
  beforeEach(() => {
    jest.clearAllMocks()
    quoteCart.mockImplementation(
      async (input: {
        lines: { productModelId: string; quantity: number }[]
        customerId?: string | null
        couponCode?: string | null
      }) => {
        const lines = input.lines
          .filter((l) => l.productModelId !== 'model-colar')
          .map((l) => ({
            ...l,
            unitPrice: '100.00',
            basePrice: '100.00',
            promotionId: null,
            promotionTargetId: null,
            discountCents: input.customerId ? 1000 * l.quantity : 0,
            lineTotal: input.customerId
              ? (90 * l.quantity).toFixed(2)
              : (100 * l.quantity).toFixed(2)
          }))
        return {
          lines,
          unavailable: input.lines
            .filter((l) => l.productModelId === 'model-colar')
            .map((l) => l.productModelId),
          applied: input.customerId
            ? [
                {
                  ruleId: RULE_ID,
                  code: 'PRIMEIRA',
                  name: 'Primeira compra',
                  discount: '10.00'
                }
              ]
            : [],
          hints: input.customerId
            ? []
            : [
                {
                  ruleId: RULE_ID,
                  code: 'PRIMEIRA',
                  kind: 'COUPON_NOT_FIRST_PURCHASE'
                }
              ],
          subtotal: '100.00',
          total: input.customerId ? '90.00' : '100.00'
        }
      }
    )
  })

  let nextIp = 1
  const post = (payload: unknown, headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: '/public/v1/cart/quote',
      payload: payload as never,
      headers: { 'x-forwarded-for': `10.2.0.${nextIp++}`, ...headers }
    })
  const CART = { items: [{ slug: 'brinco-lua', quantity: 1 }] }

  it('anônima: 200 sem credencial, sem cliente na cotação, no-store e nada gravado', async () => {
    const res = await post({ ...CART, coupon: 'primeira' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toBe('private, no-store')
    expect(quoteCart).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: null, couponCode: 'primeira' })
    )
    const body = JSON.parse(res.body)
    expect(body.applied).toEqual([])
    expect(body.hints[0]).toEqual(
      expect.objectContaining({
        kind: 'COUPON_NOT_FIRST_PURCHASE',
        code: 'PRIMEIRA',
        message: expect.stringContaining('primeira compra')
      })
    )
    expect(body.total).toBe('100.00')
    expect(orders.routeAndCreate).not.toHaveBeenCalled()
  })

  it('logada (Bearer ou cookie): a cotação recebe a cliente e a primeira compra vale', async () => {
    const token = cognito.issueAccessToken('sub-1', 'c@example.com')
    const res = await post(
      { ...CART, coupon: 'PRIMEIRA' },
      { authorization: `Bearer ${token}` }
    )
    expect(res.statusCode).toBe(200)
    expect(quoteCart).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: customer.id })
    )
    const body = JSON.parse(res.body)
    expect(body.applied).toEqual([
      {
        ruleId: RULE_ID,
        code: 'PRIMEIRA',
        name: 'Primeira compra',
        discount: '10.00'
      }
    ])
    expect(body.total).toBe('90.00')
    expect(body.lines[0]).toEqual(
      expect.objectContaining({
        slug: 'brinco-lua',
        name: 'Brinco Lua',
        quantity: 1,
        unitPrice: '100.00',
        basePrice: '100.00',
        discount: '10.00',
        lineTotal: '90.00'
      })
    )
    const viaCookie = await post(CART, {
      cookie: `preciosas_session=${token}`
    })
    expect(viaCookie.statusCode).toBe(200)
  })

  it('token inválido não derruba a cotação: segue como anônima', async () => {
    const res = await post(CART, { authorization: 'Bearer lixo' })
    expect(res.statusCode).toBe(200)
    expect(quoteCart).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: null })
    )
  })

  it('slug desconhecido ou sem preço vai para unavailable (nunca 500)', async () => {
    const res = await post({
      items: [
        { slug: 'brinco-lua', quantity: 1 },
        { slug: 'nao-existe', quantity: 1 },
        { slug: 'colar-mar', quantity: 2 }
      ]
    })
    expect(res.statusCode).toBe(200)
    const body = JSON.parse(res.body)
    expect(body.unavailable).toEqual(['nao-existe', 'colar-mar'])
    expect(body.lines.map((l: { slug: string }) => l.slug)).toEqual([
      'brinco-lua'
    ])
  })

  it('só slugs indisponíveis: 200 com linhas vazias', async () => {
    const res = await post({ items: [{ slug: 'nao-existe', quantity: 1 }] })
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body).unavailable).toEqual(['nao-existe'])
    expect(quoteCart).not.toHaveBeenCalledWith(
      expect.objectContaining({
        lines: expect.arrayContaining([expect.anything()])
      })
    )
  })

  it.each([
    ['sem itens', { items: [] }],
    ['sem corpo de itens', {}],
    ['quantidade 0', { items: [{ slug: 'brinco-lua', quantity: 0 }] }],
    ['quantidade 21', { items: [{ slug: 'brinco-lua', quantity: 21 }] }],
    [
      'quantidade fracionada',
      { items: [{ slug: 'brinco-lua', quantity: 1.5 }] }
    ],
    ['slug inválido', { items: [{ slug: 'Brinco Lua!', quantity: 1 }] }],
    [
      '21 itens distintos',
      {
        items: Array.from({ length: 21 }, (_, i) => ({
          slug: `peca-${i}`,
          quantity: 1
        }))
      }
    ],
    [
      'slug repetido que soma mais de 20',
      {
        items: [
          { slug: 'brinco-lua', quantity: 15 },
          { slug: 'brinco-lua', quantity: 6 }
        ]
      }
    ],
    ['cupom não texto', { ...CART, coupon: 123 }],
    ['cupom longo demais', { ...CART, coupon: 'X'.repeat(41) }],
    [
      'campo extra (preço do cliente)',
      { items: [{ slug: 'brinco-lua', quantity: 1, unitPrice: '1.00' }] }
    ]
  ])('payload inválido (%s): 400 e nada cotado', async (_n, payload) => {
    const res = await post(payload)
    expect(res.statusCode).toBe(400)
    expect(quoteCart).not.toHaveBeenCalled()
  })

  it('aceita 20 itens distintos e 20 peças por item (mesmo limite do checkout)', async () => {
    const res = await post({
      items: Array.from({ length: 20 }, (_, i) => ({
        slug: `peca-${i}`,
        quantity: 20
      }))
    })
    expect(res.statusCode).toBe(200)
  })

  it('throttle: o decorador fixa 20 requisições por minuto e a 21ª da mesma origem dá 429', async () => {
    const limit = Reflect.getMetadata(
      'THROTTLER:LIMITdefault',
      PublicCartQuoteController
    )
    expect(limit).toBe(20)
    const ttl = Reflect.getMetadata(
      'THROTTLER:TTLdefault',
      PublicCartQuoteController
    )
    expect(ttl).toBe(60_000)
    const headers = { 'x-forwarded-for': '10.9.9.9' }
    const send = () =>
      app.inject({
        method: 'POST',
        url: '/public/v1/cart/quote',
        payload: CART as never,
        headers
      })
    for (let i = 0; i < 20; i++) expect((await send()).statusCode).toBe(200)
    expect((await send()).statusCode).toBe(429)
  })

  it('SITE_ORIGIN não é exigido (rota só lê): sem Origin, 200', async () => {
    const res = await post(CART, { origin: SITE_ORIGIN })
    expect(res.statusCode).toBe(200)
  })
})
