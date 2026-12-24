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
import { CreatePromotionUseCase } from '@/modules/promotion/application/use-cases/create-promotion.use-case'
import { DuplicatePromotionUseCase } from '@/modules/promotion/application/use-cases/duplicate-promotion.use-case'
import { EndPromotionUseCase } from '@/modules/promotion/application/use-cases/end-promotion.use-case'
import { GetPromotionPageUseCase } from '@/modules/promotion/application/use-cases/get-promotion-page.use-case'
import { GetPromotionUseCase } from '@/modules/promotion/application/use-cases/get-promotion.use-case'
import { UpdatePromotionUseCase } from '@/modules/promotion/application/use-cases/update-promotion.use-case'
import { PROMOTION_ADMIN_REPOSITORY } from '@/modules/promotion/domain/repositories/promotion-admin.repository'
import { PromotionController } from '@/modules/promotion/presentation/promotion.controller'
import { CATALOG_QUERY_REPOSITORY } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { PromotionCaslRule } from '@/shared/infra/auth/casl/rules/promotion.rules'
import { JwtStrategy } from '@/shared/infra/auth/jwt/jwt.strategy'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { FakeAdminRepo, makeCatalog, makeView, MODEL } from './promotion-fakes'
import { tokenAccounts } from '../helpers/token-accounts'

describe('promotions: HTTP (guards, validação e formato dos erros)', () => {
  let app: NestFastifyApplication
  let jwt: JwtService
  const repo = new FakeAdminRepo()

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
  const future = (h: number) =>
    new Date(Date.now() + h * 3_600_000).toISOString()
  const body = (over: Record<string, unknown> = {}) => ({
    name: 'Black Friday',
    kind: 'FIXED_PRICE',
    startsAt: future(1),
    endsAt: future(48),
    targets: [{ productModelId: MODEL, value: '160.00', unitLimit: 5 }],
    ...over
  })

  beforeAll(async () => {
    const config = makeConfig({ env: 'production' })
    ;(globalThis as any).__customerAuthTestConfig = config
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({ secret: INTERNAL_SECRET })
      ],
      controllers: [PromotionController],
      providers: [
        JwtStrategy,
        { provide: 'UserRepository', useValue: accounts },
        { provide: AppConfigService, useValue: config },
        CreatePromotionUseCase,
        UpdatePromotionUseCase,
        EndPromotionUseCase,
        DuplicatePromotionUseCase,
        GetPromotionPageUseCase,
        GetPromotionUseCase,
        { provide: PROMOTION_ADMIN_REPOSITORY, useValue: repo },
        { provide: CATALOG_QUERY_REPOSITORY, useValue: makeCatalog() },
        { provide: 'CASL_RULE_BUILDERS', useValue: [new PromotionCaslRule()] },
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
      ['GET', '/promotions/page'],
      ['GET', `/promotions/${id}`],
      ['POST', '/promotions'],
      ['PATCH', `/promotions/${id}`],
      ['POST', `/promotions/${id}/end`],
      ['POST', `/promotions/${id}/duplicate`]
    ] as const
  const payloadFor = (method: string, url: string) =>
    method === 'POST' && url === '/promotions'
      ? body()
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
        expect([401, 403]).toContain(res.statusCode)
      }
    }
    expect(repo.rows.size).toBe(1)
    expect(repo.rows.get(id)?.name).toBe('Black Friday')
  })

  it('encerrar promoção já encerrada: 409', async () => {
    const id = repo.seed(
      makeView({
        startsAt: new Date(Date.now() - 10 * 3_600_000),
        endedAt: new Date()
      })
    ).id
    const res = await call('POST', `/promotions/${id}/end`, auth(Role.ADMIN))
    expect(res.statusCode).toBe(409)
  })

  it('revendedora recebe 403 em todas as rotas', async () => {
    const id = repo.seed(makeView()).id
    const h = auth(Role.RESELLER)
    const res = await Promise.all([
      call('GET', '/promotions/page', h),
      call('GET', `/promotions/${id}`, h),
      call('POST', '/promotions', h, body()),
      call('PATCH', `/promotions/${id}`, h, { name: 'x' }),
      call('POST', `/promotions/${id}/end`, h),
      call('POST', `/promotions/${id}/duplicate`, h)
    ])
    expect(res.map((r) => r.statusCode)).toEqual([403, 403, 403, 403, 403, 403])
    expect(repo.rows.size).toBe(1)
  })

  it('administração cria (201), lista, lê, edita, duplica e encerra', async () => {
    const h = auth(Role.ADMIN)
    const created = await call('POST', '/promotions', h, body())
    expect(created.statusCode).toBe(201)
    const dto = JSON.parse(created.body)
    expect(dto.status).toBe('SCHEDULED')
    expect(dto.targets[0].remaining).toBe(5)

    const page = JSON.parse(
      (await call('GET', '/promotions/page?q=black', h)).body
    )
    expect(page.total).toBe(1)
    expect(
      JSON.parse((await call('GET', `/promotions/${dto.id}`, h)).body).id
    ).toBe(dto.id)

    const patched = await call('PATCH', `/promotions/${dto.id}`, h, {
      name: 'Outra'
    })
    expect(patched.statusCode).toBe(200)
    expect(JSON.parse(patched.body).name).toBe('Outra')

    const dup = JSON.parse(
      (await call('POST', `/promotions/${dto.id}/duplicate`, h)).body
    )
    expect(dup).toMatchObject({
      name: 'Outra (cópia)',
      startsAt: null,
      endsAt: null
    })

    const ended = await call('POST', `/promotions/${dto.id}/end`, h)
    expect(ended.statusCode).toBe(200)
    expect(JSON.parse(ended.body).status).toBe('ENDED')
    expect(
      (await call('POST', `/promotions/${dto.id}/end`, h)).statusCode
    ).toBe(409)
  })

  it('payload inválido: 400 com mensagem em português para cada regra', async () => {
    const h = auth(Role.ADMIN)
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ endsAt: future(0.5) }, /término.*depois.*início/i],
      [{ targets: [{ value: '10.00' }] }, /preço fixo.*modelo/i],
      [
        {
          kind: 'PERCENT_OFF',
          targets: [{ value: '10', unitLimit: 3 }]
        },
        /limite.*modelo/i
      ],
      [
        { kind: 'PERCENT_OFF', targets: [{ value: '101' }] },
        /percentual.*100/i
      ],
      [{ kind: 'PERCENT_OFF', targets: [{ value: '100' }] }, /menor que 100/i],
      // estouro de numeric(12,2) e de integer: 400, nunca 500
      [
        { targets: [{ productModelId: MODEL, value: '99999999999999.99' }] },
        /valor/i
      ],
      [
        {
          targets: [{ productModelId: MODEL, value: '10.00', unitLimit: 3e9 }]
        },
        /limite.*máximo/i
      ],
      [
        { targets: [{ productModelId: MODEL, value: '240.00' }] },
        /menor que o preço atual/i
      ],
      [{ name: '' }, /nome/i],
      [{ kind: 'OUTRO' }, /tipo/i],
      [{ startsAt: 'ontem' }, /início/i],
      [{ targets: [{ productModelId: 'x', value: '10.00' }] }, /peça/i]
    ]
    for (const [over, msg] of cases) {
      const res = await call('POST', '/promotions', h, body(over))
      expect(res.statusCode).toBe(400)
      const message = JSON.parse(res.body).message
      expect(Array.isArray(message) ? message.join(' ') : message).toMatch(msg)
    }
    expect(repo.rows.size).toBe(0)
  })

  it('id inválido: 400; inexistente: 404', async () => {
    const h = auth(Role.ADMIN)
    expect((await call('GET', '/promotions/abc', h)).statusCode).toBe(400)
    expect(
      (await call('GET', `/promotions/${randomUUID()}`, h)).statusCode
    ).toBe(404)
  })

  it('filtro de status inválido: 400', async () => {
    const res = await call(
      'GET',
      '/promotions/page?status=NADA',
      auth(Role.ADMIN)
    )
    expect(res.statusCode).toBe(400)
  })
})
