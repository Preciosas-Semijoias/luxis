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
import { BatchItemSpecController } from '@/modules/specs/presentation/batch-item-spec.controller'
import { SpecsComparisonController } from '@/modules/specs/presentation/specs-comparison.controller'
import { ModelSupplierSpecController } from '@/modules/specs/presentation/model-supplier-spec.controller'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { QualityCaslRule } from '@/shared/infra/auth/casl/rules/quality.rules'
import { JwtStrategy } from '@/shared/infra/auth/jwt/jwt.strategy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { tokenAccounts } from '../helpers/token-accounts'

const SECRET = 'specs-http-spec'
const controllers = [
  ModelSupplierSpecController,
  BatchItemSpecController,
  SpecsComparisonController
]

const stub = () =>
  new Proxy(
    {},
    {
      get: (_t, prop) =>
        prop === 'then' ? undefined : jest.fn().mockResolvedValue({})
    }
  )
const id = () => randomUUID()

type M = 'get' | 'put' | 'post' | 'delete'
/** Toda rota dos controllers entra aqui. */
const ROUTES: [string, M, string][] = [
  ['listar combinado', 'get', `/specs/models/${id()}/suppliers`],
  ['gravar combinado', 'put', `/specs/models/${id()}/suppliers/${id()}`],
  ['remover combinado', 'delete', `/specs/models/${id()}/suppliers/${id()}`],
  ['itens do lote', 'get', `/specs/batches/${id()}/items`],
  ['conferir item', 'put', `/specs/batches/${id()}/items/${id()}`],
  ['peso da peça', 'put', `/specs/products/${id()}/measured-weight`],
  [
    'ocorrência fora do combinado',
    'post',
    `/specs/batches/${id()}/items/${id()}/occurrences`
  ],
  ['comparação por modelo', 'get', `/specs/models/${id()}/comparison`]
]

describe('Especificações: HTTP com guards reais (401 sem login, 403 revendedora)', () => {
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

  const call = (method: M, url: string, auth?: string) =>
    app.inject({
      method: method.toUpperCase() as 'GET',
      url,
      payload: method === 'put' || method === 'post' ? {} : undefined,
      headers: auth ? { authorization: `Bearer ${auth}` } : {}
    })

  it('cobre todas as rotas dos controllers', () => {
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
