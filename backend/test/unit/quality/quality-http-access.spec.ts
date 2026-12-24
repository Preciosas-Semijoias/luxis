import 'reflect-metadata'
import { ValidationPipe } from '@nestjs/common'
import { METHOD_METADATA } from '@nestjs/common/constants'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import { Test } from '@nestjs/testing'
import { randomUUID } from 'crypto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { QualityOccurrenceController } from '@/modules/quality/presentation/quality-occurrence.controller'
import { SupplierDispatchController } from '@/modules/quality/presentation/supplier-dispatch.controller'
import { SupplierQualityController } from '@/modules/quality/presentation/supplier-quality.controller'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { QualityCaslRule } from '@/shared/infra/auth/casl/rules/quality.rules'
import { JwtStrategy } from '@/shared/infra/auth/jwt/jwt.strategy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { tokenAccounts } from '../helpers/token-accounts'

const SECRET = 'quality-http-spec'
const controllers = [
  QualityOccurrenceController,
  SupplierDispatchController,
  SupplierQualityController
]

/** Cada dependência dos controllers vira um dublê que responde `{}`/`[]`. */
const stub = () =>
  new Proxy(
    {},
    {
      get: (_t, prop) =>
        prop === 'then' ? undefined : jest.fn().mockResolvedValue({})
    }
  )

const id = () => randomUUID()

/** As 14 rotas do módulo (cada controller novo/rota nova precisa entrar aqui). */
const ROUTES: [string, 'get' | 'post' | 'delete', string][] = [
  ['abrir ocorrência', 'post', '/quality/occurrences'],
  ['cancelar ocorrência', 'post', `/quality/occurrences/${id()}/cancel`],
  ['descartar ocorrência', 'post', `/quality/occurrences/${id()}/discard`],
  ['listar ocorrências', 'get', '/quality/occurrences'],
  ['criar remessa', 'post', '/quality/dispatches'],
  ['incluir na remessa', 'post', `/quality/dispatches/${id()}/occurrences`],
  ['enviar remessa', 'post', `/quality/dispatches/${id()}/send`],
  ['fechar remessa', 'post', `/quality/dispatches/${id()}/close`],
  ['cancelar remessa', 'post', `/quality/dispatches/${id()}/cancel`],
  [
    'tirar da remessa',
    'delete',
    `/quality/dispatches/${id()}/occurrences/${id()}`
  ],
  ['conferir item', 'post', `/quality/dispatch-items/${id()}/resolve`],
  ['listar remessas', 'get', '/quality/dispatches'],
  ['detalhar remessa', 'get', `/quality/dispatches/${id()}`],
  ['resumo por fornecedor', 'get', '/quality/suppliers']
]

describe('Qualidade: HTTP com guards reais (401 sem login, 403 revendedora)', () => {
  let app: NestFastifyApplication
  let jwt: JwtService

  beforeAll(async () => {
    const deps = new Set<unknown>()
    for (const c of controllers) {
      for (const dep of (Reflect.getMetadata('design:paramtypes', c) ??
        []) as unknown[]) {
        deps.add(dep)
      }
    }
    deps.delete(CustomLogger)
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({ secret: SECRET })],
      controllers,
      providers: [
        JwtStrategy,
        { provide: 'UserRepository', useValue: accounts },
        {
          provide: AppConfigService,
          useValue: {
            getAuthCookieName: () => 'preciosas_token',
            getJwtSecret: () => SECRET
          }
        },
        {
          provide: CustomLogger,
          useValue: { log: jest.fn(), warn: jest.fn(), error: jest.fn() }
        },
        { provide: 'CASL_RULE_BUILDERS', useValue: [new QualityCaslRule()] },
        { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory },
        ...[...deps].map((dep) => ({ provide: dep as never, useValue: stub() }))
      ]
    }).compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter()
    )
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }))
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    jwt = moduleRef.get(JwtService)
  })
  afterAll(() => app.close())

  const accounts = tokenAccounts()
  const token = (role: Role) =>
    jwt.sign({
      sub: accounts.add(role),
      email: `${role}@preciosas.dev`,
      role,
      status: 'ACTIVE',
      name: role
    })

  const call = (
    method: 'get' | 'post' | 'delete',
    url: string,
    auth?: string
  ) =>
    app.inject({
      method: method.toUpperCase() as 'GET',
      url,
      payload: method === 'post' ? {} : undefined,
      headers: auth ? { authorization: `Bearer ${auth}` } : {}
    })

  it('cobre todas as rotas dos controllers (nenhuma fica sem teste de acesso)', () => {
    const declared = controllers.reduce(
      (n, c) =>
        n +
        Object.getOwnPropertyNames(c.prototype).filter(
          (name) =>
            name !== 'constructor' &&
            Reflect.hasMetadata(METHOD_METADATA, c.prototype[name])
        ).length,
      0
    )
    expect(ROUTES).toHaveLength(declared)
  })

  it.each(ROUTES)('%s: sem login = 401', async (_n, method, url) => {
    expect((await call(method, url)).statusCode).toBe(401)
  })

  it.each(ROUTES)('%s: revendedora = 403', async (_n, method, url) => {
    expect((await call(method, url, token(Role.RESELLER))).statusCode).toBe(403)
  })

  it.each(ROUTES)(
    '%s: admin e assistente passam dos guards',
    async (_n, method, url) => {
      for (const role of [Role.ADMIN, Role.ASSISTANT]) {
        const status = (await call(method, url, token(role))).statusCode
        expect([401, 403]).not.toContain(status)
      }
    }
  )
})
