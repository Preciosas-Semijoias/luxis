// O harness vem primeiro: ele troca o ConfigModule real por um simulado.
import { INTERNAL_SECRET, makeConfig } from '../customer-auth/harness'
import { ValidationPipe } from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { randomUUID } from 'crypto'
import { CreateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/create-cart-rule.use-case'
import { DuplicateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/duplicate-cart-rule.use-case'
import { EndCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/end-cart-rule.use-case'
import { GetCartRulePageUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-rule-page.use-case'
import { GetCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-rule.use-case'
import { UpdateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/update-cart-rule.use-case'
import { CART_RULE_ADMIN_REPOSITORY } from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'
import { CartRuleAdminController } from '@/modules/cart-rule/presentation/cart-rule-admin.controller'
import { CATALOG_QUERY_REPOSITORY } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CartRuleCaslRule } from '@/shared/infra/auth/casl/rules/cart-rule.rules'
import { JwtStrategy } from '@/shared/infra/auth/jwt/jwt.strategy'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import {
  at,
  CATEGORY,
  FakeCartRuleAdminRepo,
  makeCatalog,
  makeView,
  MODEL,
  MODEL_2,
  validBody
} from './cart-rule-admin-fakes'
import { tokenAccounts } from '../helpers/token-accounts'

describe('cart-rules: HTTP (guards, validação e formato dos erros)', () => {
  let app: NestFastifyApplication
  let jwt: JwtService
  const repo = new FakeCartRuleAdminRepo()

  const accounts = tokenAccounts()
  const token = (role: Role) =>
    jwt.sign({
      sub: accounts.add(role),
      email: `${role}@example.com`,
      role,
      status: 'ACTIVE',
      name: role
    })
  const auth = (role: Role) => ({ authorization: `Bearer ${token(role)}` })

  beforeAll(async () => {
    const config = makeConfig({ env: 'production' })
    ;(globalThis as any).__customerAuthTestConfig = config
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({ secret: INTERNAL_SECRET })
      ],
      controllers: [CartRuleAdminController],
      providers: [
        JwtStrategy,
        { provide: 'UserRepository', useValue: accounts },
        { provide: AppConfigService, useValue: config },
        CreateCartRuleUseCase,
        UpdateCartRuleUseCase,
        EndCartRuleUseCase,
        DuplicateCartRuleUseCase,
        GetCartRulePageUseCase,
        GetCartRuleUseCase,
        { provide: CART_RULE_ADMIN_REPOSITORY, useValue: repo },
        { provide: CATALOG_QUERY_REPOSITORY, useValue: makeCatalog() },
        { provide: 'CASL_RULE_BUILDERS', useValue: [new CartRuleCaslRule()] },
        { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
      ]
    }).compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter({ trustProxy: true })
    )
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
  beforeEach(() => repo.rows.clear())

  const call = (
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    headers: Record<string, string>,
    payload?: unknown
  ) => app.inject({ method, url, headers, payload: payload as never })

  const routes = (id: string) =>
    [
      ['GET', '/cart-rules/page'],
      ['GET', `/cart-rules/${id}`],
      ['POST', '/cart-rules'],
      ['PATCH', `/cart-rules/${id}`],
      ['POST', `/cart-rules/${id}/end`],
      ['POST', `/cart-rules/${id}/duplicate`]
    ] as const
  const payloadFor = (method: string, url: string) =>
    method === 'POST' && url === '/cart-rules'
      ? validBody()
      : method === 'PATCH'
        ? { name: 'x' }
        : undefined

  it('sem login: 401 nas 6 rotas', async () => {
    const id = repo.seed(makeView()).id
    for (const [method, url] of routes(id)) {
      const res = await call(method, url, {}, payloadFor(method, url))
      expect([method, url, res.statusCode]).toEqual([method, url, 401])
    }
    expect(repo.rows.size).toBe(1)
  })

  it('token de cliente (papel CUSTOMER, ou assinado por outra chave): 401/403 nas 6 rotas', async () => {
    const id = repo.seed(makeView()).id
    const claims = {
      sub: randomUUID(),
      email: 'cli@example.com',
      role: 'CUSTOMER',
      status: 'ACTIVE',
      name: 'Cli'
    }
    const foreign = new JwtService({ secret: 'outra-chave-qualquer' })
    for (const bearer of [jwt.sign(claims), foreign.sign(claims)]) {
      for (const [method, url] of routes(id)) {
        const res = await call(
          method,
          url,
          { authorization: `Bearer ${bearer}` },
          payloadFor(method, url)
        )
        expect([method, url, [401, 403].includes(res.statusCode)]).toEqual([
          method,
          url,
          true
        ])
      }
    }
    expect(repo.rows.size).toBe(1)
    expect(repo.rows.get(id)?.name).toBe('Dez por cento')
    expect(repo.rows.get(id)?.endedAt).toBeNull()
  })

  it('revendedora recebe 403 em TODAS as rotas e nada muda', async () => {
    const id = repo.seed(makeView()).id
    const h = auth(Role.RESELLER)
    for (const [method, url] of routes(id)) {
      const res = await call(method, url, h, payloadFor(method, url))
      expect([method, url, res.statusCode]).toEqual([method, url, 403])
    }
    expect(repo.rows.size).toBe(1)
    expect(repo.rows.get(id)?.name).toBe('Dez por cento')
    expect(repo.rows.get(id)?.endedAt).toBeNull()
  })

  it('administração cria (201), lista, lê, edita, duplica e encerra', async () => {
    const h = auth(Role.ADMIN)
    const created = await call(
      'POST',
      '/cart-rules',
      h,
      validBody({ code: ' cupom10 ', maxUses: 300 })
    )
    expect(created.statusCode).toBe(201)
    const dto = JSON.parse(created.body)
    expect(dto).toMatchObject({
      status: 'SCHEDULED',
      code: 'CUPOM10',
      usage: { consumed: 0, reserved: 0, remaining: 300, perCustomer: 1 }
    })

    const page = JSON.parse(
      (
        await call(
          'GET',
          '/cart-rules/page?q=dez&kind=ORDER_DISCOUNT&status=SCHEDULED',
          h
        )
      ).body
    )
    expect(page.total).toBe(1)
    expect(repo.lastPage).toMatchObject({
      q: 'dez',
      kind: 'ORDER_DISCOUNT',
      status: 'SCHEDULED'
    })
    expect(
      JSON.parse((await call('GET', `/cart-rules/${dto.id}`, h)).body).id
    ).toBe(dto.id)

    const patched = await call('PATCH', `/cart-rules/${dto.id}`, h, {
      name: 'Outra'
    })
    expect(patched.statusCode).toBe(200)
    expect(JSON.parse(patched.body).name).toBe('Outra')

    const dup = JSON.parse(
      (await call('POST', `/cart-rules/${dto.id}/duplicate`, h)).body
    )
    expect(dup).toMatchObject({
      name: 'Outra (cópia)',
      code: null,
      startsAt: null,
      endsAt: null
    })

    const ended = await call('POST', `/cart-rules/${dto.id}/end`, h)
    expect(ended.statusCode).toBe(200)
    expect(JSON.parse(ended.body).status).toBe('ENDED')
    expect(
      (await call('POST', `/cart-rules/${dto.id}/end`, h)).statusCode
    ).toBe(409)
  })

  it('payload inválido: 400 com mensagem em português para cada regra', async () => {
    const h = auth(Role.ADMIN)
    const combo = { productModelId: MODEL, quantity: 1 }
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ endsAt: at(0.5).toISOString() }, /término.*depois.*início/i],
      [{ code: '' }, /código/i],
      [{ code: 'a b' }, /código/i],
      [{ code: 'ab' }, /código/i],
      [{ code: 'a'.repeat(33) }, /código/i],
      [{ maxUses: 1_000_001 }, /limite.*usos/i],
      [{ maxUses: 3e9 }, /limite.*usos/i],
      [{ perCustomerUses: 0 }, /por cliente/i],
      [{ params: { discountKind: 'PERCENT', value: '100' } }, /menor que 100/i],
      [{ params: { discountKind: 'AMOUNT', value: '99999999999' } }, /valor/i],
      [
        {
          params: {
            discountKind: 'PERCENT',
            value: '10',
            tiers: [
              { by: 'ITEMS', min: '3', value: '10' },
              { by: 'TOTAL', min: '300', value: '12' }
            ]
          }
        },
        /mesmo critério/i
      ],
      [{ kind: 'BUY_X_GET_Y', params: { buy: 0, get: 1 } }, /compre.*inteiro/i],
      [
        { kind: 'BUY_X_GET_Y', params: { buy: 2, get: 1, percentOff: '0' } },
        /maior que zero/i
      ],
      [
        {
          kind: 'BUNDLE',
          scope: { models: [MODEL, MODEL_2] },
          params: { items: [combo], bundlePrice: '10' }
        },
        /duas unidades/i
      ],
      [
        {
          kind: 'BUNDLE',
          scope: { models: [MODEL, MODEL_2] },
          params: {
            items: [combo, { productModelId: MODEL_2, quantity: 1 }],
            bundlePrice: '180'
          }
        },
        /menor que a soma/i
      ],
      [{ scope: {} }, /escopo/i],
      [{ scope: { categories: [randomUUID()] } }, /categoria/i],
      [{ scope: { models: ['x'] } }, /peça/i],
      [{ customerIds: [randomUUID()] }, /cliente/i],
      [{ priority: 99999 }, /prioridade/i],
      [{ name: '' }, /nome/i],
      [{ kind: 'OUTRO' }, /tipo/i],
      [{ startsAt: 'ontem' }, /início/i],
      [{ params: undefined }, /parâmetros/i]
    ]
    for (const [over, msg] of cases) {
      const res = await call('POST', '/cart-rules', h, validBody(over))
      expect([JSON.stringify(over), res.statusCode]).toEqual([
        JSON.stringify(over),
        400
      ])
      const message = JSON.parse(res.body).message
      expect(
        [
          JSON.stringify(over),
          Array.isArray(message) ? message.join(' ') : message
        ].join(' ')
      ).toMatch(msg)
    }
    expect(repo.rows.size).toBe(0)
    void CATEGORY
  })

  it('campo desconhecido no corpo: 400 (nada de gravar às cegas)', async () => {
    const res = await call(
      'POST',
      '/cart-rules',
      auth(Role.ADMIN),
      validBody({ usesConsumed: 0 })
    )
    expect(res.statusCode).toBe(400)
  })

  it('id inválido: 400; inexistente: 404; filtros inválidos: 400', async () => {
    const h = auth(Role.ADMIN)
    expect((await call('GET', '/cart-rules/abc', h)).statusCode).toBe(400)
    expect(
      (await call('GET', `/cart-rules/${randomUUID()}`, h)).statusCode
    ).toBe(404)
    expect(
      (await call('GET', '/cart-rules/page?status=NADA', h)).statusCode
    ).toBe(400)
    expect(
      (await call('GET', '/cart-rules/page?kind=NADA', h)).statusCode
    ).toBe(400)
  })

  it('PATCH depois de começar com campo estrutural: 400 em português', async () => {
    const h = auth(Role.ADMIN)
    const id = repo.seed(makeView({ startsAt: at(-3) })).id
    const res = await call('PATCH', `/cart-rules/${id}`, h, { priority: 3 })
    expect(res.statusCode).toBe(400)
    expect(JSON.parse(res.body).message).toMatch(/já começou/i)
  })
})
