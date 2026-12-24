// O harness vem primeiro: ele troca o ConfigModule real (que valida o ambiente) por um simulado.
import {
  INTERNAL_SECRET,
  SITE_ORIGIN,
  makeConfig
} from '../customer-auth/harness'
import fastifyCookie from '@fastify/cookie'
import { CART_RULE_REPOSITORY } from '@/modules/cart-rule/domain/repositories/cart-rule.repository'
import { PROMOTION_REPOSITORY } from '@/modules/promotion/domain/repositories/promotion.repository'
import { ValidationPipe } from '@nestjs/common'
import { APP_GUARD, HttpAdapterHost } from '@nestjs/core'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { randomUUID, UUID } from 'crypto'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { CreateOrderUseCase } from '@/modules/order/application/use-cases/create-order.use-case'
import { GetOrderUseCase } from '@/modules/order/application/use-cases/get-order.use-case'
import { SetOrderItemAvailabilityUseCase } from '@/modules/order/application/use-cases/set-order-item-availability.use-case'
import { OrderItem } from '@/modules/order/domain/entities/order-item.entity'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import { GetOrderPageUseCase } from '@/modules/order/application/use-cases/get-order-page.use-case'
import { GetMyOrdersUseCase } from '@/modules/order/application/use-cases/get-my-orders.use-case'
import { MarkOrderWaOpenedUseCase } from '@/modules/order/application/use-cases/mark-order-wa-opened.use-case'
import { ConfirmOrderUseCase } from '@/modules/order/application/use-cases/confirm-order.use-case'
import { PreviewOrderConfirmationUseCase } from '@/modules/order/application/use-cases/preview-order-confirmation.use-case'
import { CreateSaleUseCase } from '@/modules/sale/application/use-cases/create/create-sale.use-case'
import { UpdateOrderStatusUseCase } from '@/modules/order/application/use-cases/update-order-status.use-case'
import { RESELLER_CATALOG_REPOSITORY } from '@/modules/reseller-catalog/domain/reseller-catalog.repository'
import { ORDER_REPOSITORY } from '@/modules/order/domain/repositories/order.repository'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { OrderController } from '@/modules/order/presentation/order.controller'
import { PublicOrderController } from '@/modules/order/presentation/public-order.controller'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { OrderCaslRule } from '@/shared/infra/auth/casl/rules/order.rules'
import { JwtStrategy } from '@/shared/infra/auth/jwt/jwt.strategy'
import { COGNITO_PORT } from '@/shared/infra/cognito/cognito.port'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import {
  collectKeys,
  makeCustomer,
  makeOrder,
  SETTINGS
} from './order-fixtures'
import { tokenAccounts } from '../helpers/token-accounts'

/** Rotas de pedido com os guards, o ValidationPipe e o filtro de erro REAIS. */
describe('orders: HTTP (guards, validação e formato dos erros)', () => {
  let app: NestFastifyApplication
  let cognito: FakeCognitoAdapter
  let jwt: JwtService

  const resellerId = randomUUID()
  const otherResellerId = randomUUID()
  const ITEM_ID = randomUUID()
  const ITEM_MODEL = randomUUID()
  const order = makeOrder({
    resellerId,
    code: 'K7M2QX',
    items: [
      new OrderItem(
        ITEM_ID as never,
        ITEM_MODEL as never,
        2,
        '10.00',
        OrderItemAvailability.UNKNOWN,
        0,
        null,
        null,
        null
      )
    ]
  })
  let customerStatusActive = true

  const orders = {
    findModelsBySlugs: jest
      .fn()
      .mockImplementation(async (slugs: string[]) =>
        slugs
          .filter((slug) =>
            ['brinco-lua', 'anel-sol', 'colar-mar'].includes(slug)
          )
          .map((slug) => ({ slug, modelId: `model-${slug}`, name: slug }))
      ),
    routeAndCreate: jest.fn().mockImplementation(async () => ({
      order,
      reused: false,
      resellerPhone: '(21) 98888-7777'
    })),
    markWaOpened: jest
      .fn()
      .mockImplementation(async (code: string) => code === 'K7M2QX'),
    findById: jest
      .fn()
      .mockImplementation(async (id: string) =>
        id === order.id ? order : null
      ),
    transition: jest
      .fn()
      .mockImplementation(async (id, _f, to) => makeOrder({ id, status: to })),
    findDetail: jest.fn().mockImplementation(async (id: string) =>
      id === order.id
        ? {
            order,
            customerId: order.customerId,
            customerName: 'Maria',
            customerPhone: '11987654321',
            itemNames: { [ITEM_MODEL]: 'Brinco Lua' }
          }
        : null
    ),
    nearbyHolders: jest.fn().mockResolvedValue([]),
    setItemAvailability: jest
      .fn()
      .mockImplementation(
        async (_o: string, itemId: string) => itemId === ITEM_ID
      ),
    findProductModelIds: jest.fn().mockResolvedValue(new Map()),
    confirm: jest.fn().mockResolvedValue(true),
    revertConfirmation: jest.fn().mockResolvedValue(true),
    pageForReseller: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    pageForAdmin: jest.fn().mockResolvedValue({ items: [], total: 0 })
  }
  const portfolio = { addCustomerOnOrderHandled: jest.fn() }
  const createSale = { execute: jest.fn().mockResolvedValue({ id: 'sale-1' }) }

  const accounts = tokenAccounts()
  const internal = (role: Role, id: string = randomUUID()) =>
    jwt.sign({
      sub: accounts.add(role, id as UUID),
      email: `${role}@example.com`,
      role,
      status: 'ACTIVE',
      name: role
    })

  beforeAll(async () => {
    const config = makeConfig({ env: 'production', ordersPerDay: 1000 })
    // o ConfigModule simulado do harness entrega esta configuração
    ;(globalThis as any).__customerAuthTestConfig = config
    cognito = new FakeCognitoAdapter()
    const moduleRef = await Test.createTestingModule({
      imports: [
        CustomerAuthModule,
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100_000 }]),
        PassportModule,
        JwtModule.register({ secret: INTERNAL_SECRET })
      ],
      controllers: [PublicOrderController, OrderController],
      providers: [
        JwtStrategy,
        { provide: 'UserRepository', useValue: accounts },
        CreateOrderUseCase,
        MarkOrderWaOpenedUseCase,
        GetMyOrdersUseCase,
        GetOrderPageUseCase,
        UpdateOrderStatusUseCase,
        GetOrderUseCase,
        SetOrderItemAvailabilityUseCase,
        PreviewOrderConfirmationUseCase,
        ConfirmOrderUseCase,
        { provide: CreateSaleUseCase, useValue: createSale },
        { provide: AppConfigService, useValue: config },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: ORDER_REPOSITORY, useValue: orders },
        { provide: RESELLER_CATALOG_REPOSITORY, useValue: {} },
        {
          provide: PROMOTION_REPOSITORY,
          useValue: { findTargetUsage: async () => [] }
        },
        {
          provide: CART_RULE_REPOSITORY,
          useValue: { findByIds: async () => [] }
        },
        {
          provide: 'CustomerRepository',
          useValue: {
            findByCognitoSub: async () =>
              customerStatusActive
                ? makeCustomer()
                : makeCustomer({ status: 'PENDING_PROFILE' as never })
          }
        },
        {
          provide: PRICING_SERVICE,
          useValue: {
            currentPrices: async () => new Map([[ITEM_MODEL, '12.00']]),
            // 'colar-mar' fica sem preço; os demais custam 10,00 (preço só do servidor)
            quoteCart: async ({
              lines
            }: {
              lines: { productModelId: string; quantity: number }[]
            }) => ({
              lines: lines
                .filter((l) => l.productModelId !== 'model-colar-mar')
                .map((l) => ({
                  ...l,
                  unitPrice: '10.00',
                  basePrice: '10.00',
                  promotionId: null,
                  promotionTargetId: null,
                  discountCents: 0,
                  lineTotal: '10.00'
                })),
              unavailable: lines
                .filter((l) => l.productModelId === 'model-colar-mar')
                .map((l) => l.productModelId),
              applied: [],
              hints: [],
              subtotal: '0.00',
              total: '0.00'
            })
          }
        },
        {
          provide: 'SiteSettingsRepository',
          useValue: { get: async () => SETTINGS }
        },
        { provide: 'CustomerPortfolioService', useValue: portfolio },
        { provide: 'CASL_RULE_BUILDERS', useValue: [new OrderCaslRule()] },
        { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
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
    jwt = moduleRef.get(JwtService)
  })
  afterAll(() => app.close())
  beforeEach(() => {
    customerStatusActive = true
    jest.clearAllMocks()
  })

  const customerToken = () => cognito.issueAccessToken('sub-1', 'c@example.com')
  const CART = { items: [{ slug: 'brinco-lua', quantity: 1 }] }
  // cada POST sai de um IP diferente: o limite de 20/min da rota não interfere
  let nextIp = 1
  const post = (
    payload: unknown,
    headers: Record<string, string> = {},
    url = '/public/v1/orders'
  ) =>
    app.inject({
      method: 'POST',
      url,
      payload: payload as never,
      headers: { 'x-forwarded-for': `10.1.0.${nextIp++}`, ...headers }
    })

  describe('POST /public/v1/orders', () => {
    it('sem credencial: 401', async () => {
      const res = await post(CART, { origin: SITE_ORIGIN })
      expect(res.statusCode).toBe(401)
      expect(orders.routeAndCreate).not.toHaveBeenCalled()
    })

    it('token interno (admin/revendedora) não vale como cliente: 401', async () => {
      const res = await post(CART, {
        origin: SITE_ORIGIN,
        authorization: `Bearer ${internal(Role.ADMIN)}`
      })
      expect(res.statusCode).toBe(401)
    })

    it('cookie de sessão sem Origin (CSRF): 403', async () => {
      const res = await post(CART, {
        cookie: `preciosas_session=${customerToken()}`
      })
      expect(res.statusCode).toBe(403)
      expect(orders.routeAndCreate).not.toHaveBeenCalled()
    })

    it('cookie com Origin de fora da lista: 403', async () => {
      const res = await post(CART, {
        cookie: `preciosas_session=${customerToken()}`,
        origin: 'https://malicioso.example.net'
      })
      expect(res.statusCode).toBe(403)
    })

    it('cookie + Origin do site: 201 só com code, waUrl e assignedTo', async () => {
      const res = await post(CART, {
        cookie: `preciosas_session=${customerToken()}`,
        origin: SITE_ORIGIN
      })
      expect(res.statusCode).toBe(201)
      const body = JSON.parse(res.body)
      expect(Object.keys(body).sort()).toEqual(['assignedTo', 'code', 'waUrl'])
      expect(body.code).toBe('K7M2QX')
      expect(body.waUrl).toMatch(/^https:\/\/wa\.me\/5521988887777\?text=/)
      const keys = collectKeys(body)
      for (const k of [
        'resellerId',
        'distanceKm',
        'lat',
        'lng',
        'name',
        'phone'
      ]) {
        expect(keys.has(k)).toBe(false)
      }
    })

    it('Bearer (app) dispensa Origin: 201', async () => {
      const res = await post(CART, {
        authorization: `Bearer ${customerToken()}`
      })
      expect(res.statusCode).toBe(201)
    })

    it('perfil incompleto: 409 com error PROFILE_INCOMPLETE e mensagem genérica', async () => {
      customerStatusActive = false
      const res = await post(CART, {
        authorization: `Bearer ${customerToken()}`
      })
      expect(res.statusCode).toBe(409)
      const body = JSON.parse(res.body)
      expect(body.error).toBe('PROFILE_INCOMPLETE')
      expect(body.message).toBe('Complete seu cadastro para continuar.')
    })

    it('item sem modelo ou sem preço: 409 ITEMS_UNAVAILABLE com unavailableSlugs no corpo', async () => {
      const res = await post(
        {
          items: [
            { slug: 'brinco-lua', quantity: 1 },
            { slug: 'nao-existe', quantity: 1 },
            { slug: 'colar-mar', quantity: 2 }
          ]
        },
        { authorization: `Bearer ${customerToken()}` }
      )
      expect(res.statusCode).toBe(409)
      const body = JSON.parse(res.body)
      expect(body.error).toBe('ITEMS_UNAVAILABLE')
      expect(body.message).toEqual(expect.any(String))
      expect(body.unavailableSlugs).toEqual(['nao-existe', 'colar-mar'])
      expect(orders.routeAndCreate).not.toHaveBeenCalled()
    })

    it('preço no corpo é recusado (400): o preço gravado é o do servidor', async () => {
      const auth = { authorization: `Bearer ${customerToken()}` }
      for (const payload of [
        { items: [{ slug: 'brinco-lua', quantity: 1, unitPrice: '0.01' }] },
        { items: [{ slug: 'brinco-lua', quantity: 1, price: 1 }] },
        { ...CART, total: 1 }
      ]) {
        const res = await post(payload, auth)
        expect(res.statusCode).toBe(400)
      }
      expect(orders.routeAndCreate).not.toHaveBeenCalled()
      const ok = await post(CART, auth)
      expect(ok.statusCode).toBe(201)
      expect(orders.routeAndCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          lines: [
            {
              productModelId: 'model-brinco-lua',
              quantity: 1,
              unitPrice: '10.00',
              basePrice: '10.00',
              promotionId: null,
              promotionTargetId: null,
              discountCents: 0
            }
          ]
        })
      )
    })

    const item = (over: Record<string, unknown> = {}) => ({
      slug: 'brinco-lua',
      quantity: 1,
      ...over
    })
    it.each([
      [{}],
      [{ items: [] }],
      [{ items: 'brinco-lua' }],
      [{ slug: 'brinco-lua' }],
      [{ items: [item({ slug: '' })] }],
      [{ items: [item({ slug: 'Tem Espaço' })] }],
      [{ items: [item({ slug: 'a'.repeat(81) })] }],
      [{ items: [item({ slug: 123 })] }],
      [{ items: [item({ quantity: 0 })] }],
      [{ items: [item({ quantity: -1 })] }],
      [{ items: [item({ quantity: 1.5 })] }],
      [{ items: [item({ quantity: 21 })] }],
      [{ items: [item({ quantity: '2' })] }],
      [{ items: [{ slug: 'brinco-lua' }] }],
      [{ items: [item({ resellerId: randomUUID() })] }],
      [{ items: [item()], modelId: randomUUID() }],
      [
        {
          items: Array.from({ length: 21 }, (_, i) =>
            item({ slug: `peca-${i}` })
          )
        }
      ],
      // repetido soma antes do limite: 15 + 6 = 21
      [{ items: [item({ quantity: 15 }), item({ quantity: 6 })] }]
    ])(
      'corpo inválido %j: 400 (nada vai para o roteamento)',
      async (payload) => {
        const res = await post(payload, {
          authorization: `Bearer ${customerToken()}`
        })
        expect(res.statusCode).toBe(400)
        expect(orders.routeAndCreate).not.toHaveBeenCalled()
      }
    )
  })

  describe('PATCH /public/v1/orders/:code/wa-opened', () => {
    const patch = (code: string, headers: Record<string, string>) =>
      app.inject({
        method: 'PATCH',
        url: `/public/v1/orders/${code}/wa-opened`,
        headers
      })

    it('sem credencial: 401; cookie sem Origin: 403', async () => {
      expect((await patch('K7M2QX', { origin: SITE_ORIGIN })).statusCode).toBe(
        401
      )
      expect(
        (
          await patch('K7M2QX', {
            cookie: `preciosas_session=${customerToken()}`
          })
        ).statusCode
      ).toBe(403)
    })

    it('dona do order: 204 sem corpo; outro código: 404', async () => {
      const headers = { authorization: `Bearer ${customerToken()}` }
      const ok = await patch('K7M2QX', headers)
      expect(ok.statusCode).toBe(204)
      expect(ok.body).toBe('')
      expect((await patch('ZZ99AA', headers)).statusCode).toBe(404)
      expect((await patch("x'--", headers)).statusCode).toBe(404)
    })
  })

  describe('rotas internas', () => {
    const get = (url: string, token?: string) =>
      app.inject({
        method: 'GET',
        url,
        headers: token ? { authorization: `Bearer ${token}` } : {}
      })
    const patchStatus = (id: string, body: unknown, token?: string) =>
      app.inject({
        method: 'PATCH',
        url: `/orders/${id}/status`,
        payload: body as never,
        headers: token ? { authorization: `Bearer ${token}` } : {}
      })

    it('sem token: 401; token de CLIENTE não vale: 401', async () => {
      expect((await get('/orders/my')).statusCode).toBe(401)
      expect((await get('/orders/my', customerToken())).statusCode).toBe(401)
      expect((await get('/orders/page', customerToken())).statusCode).toBe(401)
    })

    it('GET /orders/my: revendedora 200 (consulta só pelo id dela); assistente 403', async () => {
      const res = await get(
        '/orders/my?page=2&limit=5',
        internal(Role.RESELLER, resellerId)
      )
      expect(res.statusCode).toBe(200)
      expect(orders.pageForReseller).toHaveBeenCalledWith(
        resellerId,
        2,
        5,
        undefined
      )
      expect(
        (await get('/orders/my', internal(Role.ASSISTANT))).statusCode
      ).toBe(403)
    })

    it('GET /orders/my: limite acima de 100 ou página inválida: 400', async () => {
      const t = internal(Role.RESELLER, resellerId)
      expect((await get('/orders/my?limit=101', t)).statusCode).toBe(400)
      expect((await get('/orders/my?page=0', t)).statusCode).toBe(400)
    })

    it('GET /orders/my: filtro de status repassado; status inválido 400', async () => {
      const t = internal(Role.RESELLER, resellerId)
      const ok = await get('/orders/my?status=CONFIRMED', t)
      expect(ok.statusCode).toBe(200)
      expect(orders.pageForReseller).toHaveBeenCalledWith(
        resellerId,
        1,
        20,
        'CONFIRMED'
      )
      expect((await get('/orders/my?status=XYZ', t)).statusCode).toBe(400)
    })

    it('GET /orders/my: resposta da revendedora não traz atribuição, distância nem coordenadas', async () => {
      orders.pageForReseller.mockResolvedValueOnce({
        total: 1,
        items: [
          {
            id: randomUUID(),
            code: 'AB23CD',
            productName: 'Brinco Lua',
            status: OrderStatus.NEW,
            createdAt: new Date(),
            customerName: 'Maria',
            customerPhone: '11987654321'
          }
        ]
      })
      const res = await get('/orders/my', internal(Role.RESELLER, resellerId))
      const keys = collectKeys(JSON.parse(res.body))
      for (const k of [
        'assignedBy',
        'assignedTo',
        'distanceKm',
        'lat',
        'lng',
        'cep',
        'email',
        'cpfMask'
      ]) {
        expect(keys.has(k)).toBe(false)
      }
    })

    it('GET /orders/my: revendedora não consegue usar search/sort (campos do admin: 400)', async () => {
      const t = internal(Role.RESELLER, resellerId)
      expect((await get('/orders/my?search=a', t)).statusCode).toBe(400)
    })

    it('GET /orders/page: search e sort válidos passam; inválidos 400', async () => {
      const t = internal(Role.ADMIN)
      const ok = await get('/orders/page?search=brinco&sort=status', t)
      expect(ok.statusCode).toBe(200)
      expect(orders.pageForAdmin).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'brinco', sort: 'status' })
      )
      expect((await get('/orders/page?sort=id;DROP', t)).statusCode).toBe(400)
      expect(
        (await get(`/orders/page?search=${'a'.repeat(81)}`, t)).statusCode
      ).toBe(400)
      expect(
        (await get(`/orders/page?search=${'a'.repeat(80)}`, t)).statusCode
      ).toBe(200)
    })

    it('GET /orders/page: admin recebe assignedBy e distanceKm', async () => {
      orders.pageForAdmin.mockResolvedValueOnce({
        total: 1,
        items: [
          {
            id: randomUUID(),
            code: 'AB23CD',
            productName: 'Brinco Lua',
            status: OrderStatus.NEW,
            assignedTo: 'RESELLER',
            assignedBy: 'ROUND_ROBIN',
            distanceKm: 3.5,
            resellerId,
            resellerName: 'Rev',
            createdAt: new Date(),
            contactedAt: null,
            waOpenedAt: null,
            customerId: randomUUID(),
            customerName: 'Maria',
            customerEmail: null,
            customerCpfMask: null
          }
        ]
      })
      const res = await get('/orders/page', internal(Role.ADMIN))
      const item = JSON.parse(res.body).items[0]
      expect(item.assignedBy).toBe('ROUND_ROBIN')
      expect(item.distanceKm).toBe(3.5)
      const keys = collectKeys(JSON.parse(res.body))
      for (const k of ['lat', 'lng', 'cep', 'cpfHash', 'cpfCipher'])
        expect(keys.has(k)).toBe(false)
    })

    it('GET /orders/page: só administração (revendedora e assistente 403)', async () => {
      expect(
        (await get('/orders/page', internal(Role.RESELLER, resellerId)))
          .statusCode
      ).toBe(403)
      expect(
        (await get('/orders/page', internal(Role.ASSISTANT))).statusCode
      ).toBe(403)
      const ok = await get(
        `/orders/page?status=NEW&resellerId=${resellerId}&start=2026-12-01T00:00:00Z`,
        internal(Role.ADMIN)
      )
      expect(ok.statusCode).toBe(200)
      expect(orders.pageForAdmin).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'NEW', resellerId })
      )
    })

    it('GET /orders/page: filtros inválidos: 400', async () => {
      const t = internal(Role.ADMIN)
      expect((await get('/orders/page?status=XYZ', t)).statusCode).toBe(400)
      expect((await get('/orders/page?resellerId=abc', t)).statusCode).toBe(400)
    })

    it('PATCH status: dona 200; outra revendedora 404 igual ao inexistente', async () => {
      const dona = internal(Role.RESELLER, resellerId)
      const ok = await patchStatus(order.id, { status: 'CONTACTED' }, dona)
      expect(ok.statusCode).toBe(200)
      expect(JSON.parse(ok.body)).toEqual({
        id: order.id,
        status: OrderStatus.CONTACTED
      })
      expect(portfolio.addCustomerOnOrderHandled).toHaveBeenCalledWith(
        resellerId,
        order.customerId
      )

      const outra = internal(Role.RESELLER, otherResellerId)
      const alheio = await patchStatus(order.id, { status: 'CONTACTED' }, outra)
      const inexistente = await patchStatus(
        randomUUID(),
        { status: 'CONTACTED' },
        outra
      )
      expect(alheio.statusCode).toBe(404)
      expect(inexistente.statusCode).toBe(404)
      expect(JSON.parse(alheio.body).message).toBe(
        JSON.parse(inexistente.body).message
      )
    })

    it('PATCH status: admin altera qualquer um; assistente 403', async () => {
      expect(
        (
          await patchStatus(
            order.id,
            { status: 'CONTACTED' },
            internal(Role.ADMIN)
          )
        ).statusCode
      ).toBe(200)
      expect(
        (
          await patchStatus(
            order.id,
            { status: 'CONTACTED' },
            internal(Role.ASSISTANT)
          )
        ).statusCode
      ).toBe(403)
    })

    it.each([['EXPIRED'], ['NEW'], ['XYZ'], [undefined]])(
      'PATCH status com %s no corpo: 400',
      async (status) => {
        const res = await patchStatus(
          order.id,
          { status },
          internal(Role.RESELLER, resellerId)
        )
        expect(res.statusCode).toBe(400)
      }
    )

    it('PATCH status com id que não é uuid: 400', async () => {
      const res = await patchStatus(
        'nao-e-uuid',
        { status: 'CONTACTED' },
        internal(Role.RESELLER, resellerId)
      )
      expect(res.statusCode).toBe(400)
    })

    it('GET /orders/:id: dona 200 com itens e total; outra revendedora 404 igual ao inexistente; admin 200; assistente 403; id inválido 400', async () => {
      const dona = internal(Role.RESELLER, resellerId)
      const ok = await get(`/orders/${order.id}`, dona)
      expect(ok.statusCode).toBe(200)
      const body = JSON.parse(ok.body)
      expect(body.total).toBe('20.00')
      expect(body.items[0]).toMatchObject({ name: 'Brinco Lua', nearby: [] })
      const outra = internal(Role.RESELLER, otherResellerId)
      const alheio = await get(`/orders/${order.id}`, outra)
      const inexistente = await get(`/orders/${randomUUID()}`, outra)
      expect(alheio.statusCode).toBe(404)
      expect(inexistente.statusCode).toBe(404)
      expect(JSON.parse(alheio.body).message).toBe(
        JSON.parse(inexistente.body).message
      )
      expect(
        (await get(`/orders/${order.id}`, internal(Role.ADMIN))).statusCode
      ).toBe(200)
      expect(
        (await get(`/orders/${order.id}`, internal(Role.ASSISTANT))).statusCode
      ).toBe(403)
      expect((await get('/orders/nao-e-uuid', dona)).statusCode).toBe(400)
      expect((await get(`/orders/${order.id}`)).statusCode).toBe(401)
    })

    it('GET /orders/my e /orders/page não colidem com :id', async () => {
      expect(
        (await get('/orders/my', internal(Role.RESELLER, resellerId)))
          .statusCode
      ).toBe(200)
      expect((await get('/orders/page', internal(Role.ADMIN))).statusCode).toBe(
        200
      )
    })

    const patchAvail = (
      id: string,
      itemId: string,
      body: unknown,
      token: string
    ) =>
      app.inject({
        method: 'PATCH',
        url: `/orders/${id}/items/${itemId}/availability`,
        payload: body as never,
        headers: { authorization: `Bearer ${token}` }
      })

    it('PATCH availability: dona 200 com o detalhe; admin 200; outra 404; item alheio 404; assistente 403', async () => {
      const dona = internal(Role.RESELLER, resellerId)
      const ok = await patchAvail(
        order.id,
        ITEM_ID,
        { availability: 'MISSING' },
        dona
      )
      expect(ok.statusCode).toBe(200)
      expect(JSON.parse(ok.body).id).toBe(order.id)
      expect(orders.setItemAvailability).toHaveBeenCalledWith(
        order.id,
        ITEM_ID,
        'MISSING'
      )
      expect(
        (
          await patchAvail(
            order.id,
            ITEM_ID,
            { availability: 'HAVE' },
            internal(Role.ADMIN)
          )
        ).statusCode
      ).toBe(200)
      const outra = internal(Role.RESELLER, otherResellerId)
      expect(
        (await patchAvail(order.id, ITEM_ID, { availability: 'HAVE' }, outra))
          .statusCode
      ).toBe(404)
      expect(
        (
          await patchAvail(
            order.id,
            randomUUID(),
            { availability: 'HAVE' },
            dona
          )
        ).statusCode
      ).toBe(404)
      expect(
        (
          await patchAvail(
            order.id,
            ITEM_ID,
            { availability: 'HAVE' },
            internal(Role.ASSISTANT)
          )
        ).statusCode
      ).toBe(403)
    })

    it.each([['TALVEZ'], [''], [undefined], [1]])(
      'availability inválida (%s) dá 400 e nada é gravado',
      async (availability) => {
        orders.setItemAvailability.mockClear()
        const res = await patchAvail(
          order.id,
          ITEM_ID,
          { availability },
          internal(Role.RESELLER, resellerId)
        )
        expect(res.statusCode).toBe(400)
        expect(orders.setItemAvailability).not.toHaveBeenCalled()
      }
    )

    it('PATCH availability: campos extras (retiredQuantity) são recusados com 400', async () => {
      const res = await patchAvail(
        order.id,
        ITEM_ID,
        { availability: 'HAVE', retiredQuantity: 5 },
        internal(Role.RESELLER, resellerId)
      )
      expect(res.statusCode).toBe(400)
    })

    it('transição inválida: 409', async () => {
      const res = await patchStatus(
        order.id,
        { status: 'LOST' },
        internal(Role.RESELLER, resellerId)
      )
      expect(res.statusCode).toBe(409)
    })

    it('PATCH status com CONFIRMED: 400 e nada é gravado (a confirmação tem rota própria)', async () => {
      const res = await patchStatus(
        order.id,
        { status: 'CONFIRMED' },
        internal(Role.RESELLER, resellerId)
      )
      expect(res.statusCode).toBe(400)
      expect(orders.transition).not.toHaveBeenCalled()
    })

    describe('confirmação', () => {
      const send = (
        method: 'GET' | 'POST',
        url: string,
        token: string,
        payload?: unknown
      ) =>
        app.inject({
          method,
          url,
          payload: payload as never,
          headers: { authorization: `Bearer ${token}` }
        })

      it('GET confirmation-preview: dona 200 com linhas e totais; outra 404; assistente 403; id inválido 400', async () => {
        const url = `/orders/${order.id}/confirmation-preview`
        const ok = await send('GET', url, internal(Role.RESELLER, resellerId))
        expect(ok.statusCode).toBe(200)
        expect(ok.json()).toEqual({
          lines: [
            {
              itemId: ITEM_ID,
              name: 'Brinco Lua',
              quantity: 2,
              orderUnitPrice: '10.00',
              currentUnitPrice: '12.00',
              changed: true,
              limitExhausted: false,
              orderDiscount: '0.00',
              discount: '0.00'
            }
          ],
          orderTotal: '20.00',
          currentTotal: '24.00',
          changed: true,
          appliedRules: [],
          ruleLost: []
        })
        expect(
          (await send('GET', url, internal(Role.RESELLER, otherResellerId)))
            .statusCode
        ).toBe(404)
        expect(
          (await send('GET', url, internal(Role.ASSISTANT))).statusCode
        ).toBe(403)
        expect(
          (
            await send(
              'GET',
              '/orders/xx/confirmation-preview',
              internal(Role.ADMIN)
            )
          ).statusCode
        ).toBe(400)
      })

      const body = {
        pieces: [{ itemId: ITEM_ID, productIds: [randomUUID(), randomUUID()] }],
        priceMode: 'CURRENT',
        saleDate: '2026-12-06',
        paymentMethod: 'PIX',
        numberInstallments: 1,
        installmentsInterval: 0
      }

      it.each([
        ['sem peças', { ...body, pieces: undefined }],
        ['priceMode inválido', { ...body, priceMode: 'OUTRO' }],
        [
          'id de peça inválido',
          { ...body, pieces: [{ itemId: ITEM_ID, productIds: ['x'] }] }
        ],
        ['parcelas 0', { ...body, numberInstallments: 0 }],
        ['campo extra', { ...body, customerId: randomUUID() }]
      ])('POST confirm com corpo inválido (%s): 400', async (_n, payload) => {
        const res = await send(
          'POST',
          `/orders/${order.id}/confirm`,
          internal(Role.RESELLER, resellerId),
          payload
        )
        expect(res.statusCode).toBe(400)
        expect(createSale.execute).not.toHaveBeenCalled()
      })

      it('POST confirm: assistente 403; outra revendedora 404', async () => {
        const url = `/orders/${order.id}/confirm`
        expect(
          (await send('POST', url, internal(Role.ASSISTANT), body)).statusCode
        ).toBe(403)
        expect(
          (
            await send(
              'POST',
              url,
              internal(Role.RESELLER, otherResellerId),
              body
            )
          ).statusCode
        ).toBe(404)
      })
    })
  })
})
