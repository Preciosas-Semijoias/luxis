import { ValidationPipe } from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import type { UUID } from 'crypto'
import { ManageCatalogLinkUseCase } from '@/modules/reseller-catalog/application/use-cases/manage-catalog-link.use-case'
import {
  CATALOG_CODE_PATTERN,
  generateCatalogCode
} from '@/modules/reseller-catalog/domain/catalog-code'
import { RESELLER_CATALOG_REPOSITORY } from '@/modules/reseller-catalog/domain/reseller-catalog.repository'
import { ResellerCatalogLinkController } from '@/modules/reseller-catalog/presentation/reseller-catalog-link.controller'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { UserCaslRule } from '@/shared/infra/auth/casl/rules/user.rules'
import { JwtStrategy } from '@/shared/infra/auth/jwt/jwt.strategy'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { UserMapper } from '@/shared/infra/persistence/typeorm/user/mappers/user.mapper'
import { tokenAccounts } from '../helpers/token-accounts'
import { makeDomainUser } from '../user/user-fixtures'

const SECRET = 'segredo-de-teste'

describe('generateCatalogCode', () => {
  it('gera 12 caracteres do alfabeto, sem repetir em 1000 sorteios', () => {
    const codes = Array.from({ length: 1000 }, generateCatalogCode)
    for (const code of codes) expect(code).toMatch(CATALOG_CODE_PATTERN)
    expect(new Set(codes).size).toBe(1000)
  })

  it('o padrão recusa caracteres ambíguos e outros tamanhos', () => {
    for (const bad of [
      'abcdefgh234',
      'abcdefgh23456',
      'abcdefgh234i',
      'abcdefgh2340',
      'ABCDEFGH2345'
    ])
      expect(bad).not.toMatch(CATALOG_CODE_PATTERN)
  })
})

describe('users/me/catalog-link: HTTP (guards reais)', () => {
  let app: NestFastifyApplication
  let jwt: JwtService
  const accounts = tokenAccounts()
  const phones = new Map<UUID, string>()
  const codes = new Map<UUID, string | null>()
  const repo = {
    getCode: jest.fn(async (id: UUID) => codes.get(id) ?? null),
    setCode: jest.fn(async (id: UUID, code: string | null) => {
      codes.set(id, code)
    })
  }
  const users = {
    findById: async (id: UUID) => {
      const account = await accounts.findById(id)
      if (!account) return null
      const phone = phones.get(id) as string
      return { ...account, phone: { getValue: () => phone } }
    }
  }

  beforeAll(async () => {
    process.env.JWT_SECRET = SECRET
    const config = {
      getJwtSecret: () => SECRET,
      getAuthCookieName: () => 'preciosas_auth_token',
      isProduction: () => true
    }
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule, JwtModule.register({ secret: SECRET })],
      controllers: [ResellerCatalogLinkController],
      providers: [
        JwtStrategy,
        ManageCatalogLinkUseCase,
        { provide: AppConfigService, useValue: config },
        { provide: CustomLogger, useValue: { log: jest.fn() } },
        { provide: 'UserRepository', useValue: users },
        { provide: RESELLER_CATALOG_REPOSITORY, useValue: repo },
        { provide: 'CASL_RULE_BUILDERS', useValue: [new UserCaslRule()] },
        { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
      ]
    }).compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter()
    )
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }))
    app.useGlobalFilters(
      new GlobalExceptionFilter(config as never, app.get(HttpAdapterHost))
    )
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    jwt = moduleRef.get(JwtService)
  })

  afterAll(async () => {
    await app?.close()
  })

  beforeEach(() => jest.clearAllMocks())

  function account(role: Role, phone = '11987654321') {
    const id = accounts.add(role)
    phones.set(id, phone)
    const token = jwt.sign({ sub: id, role, status: 'ACTIVE', name: 'x' })
    const call = (method: 'GET' | 'POST' | 'DELETE') =>
      app.inject({
        method,
        url: '/users/me/catalog-link',
        headers: { authorization: `Bearer ${token}` }
      })
    return { id, call }
  }

  it('GET sem link devolve code null', async () => {
    const response = await account(Role.RESELLER).call('GET')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ code: null })
  })

  it('POST gera código e o segundo POST troca', async () => {
    const { call } = account(Role.RESELLER)
    const first = await call('POST')
    expect(first.statusCode).toBe(200)
    expect(first.json().code).toMatch(CATALOG_CODE_PATTERN)
    const second = await call('POST')
    expect(second.json().code).toMatch(CATALOG_CODE_PATTERN)
    expect(second.json().code).not.toBe(first.json().code)
    expect((await call('GET')).json()).toEqual(second.json())
  })

  it('DELETE devolve code null', async () => {
    const { call } = account(Role.RESELLER)
    await call('POST')
    const response = await call('DELETE')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ code: null })
    expect((await call('GET')).json()).toEqual({ code: null })
  })

  it.each([Role.ADMIN, Role.ASSISTANT, Role.UNASSIGNED])(
    'quem não é RESELLER recebe 403 (%s)',
    async (role) => {
      const { call } = account(role)
      for (const method of ['GET', 'POST', 'DELETE'] as const)
        expect((await call(method)).statusCode).toBe(403)
      expect(repo.setCode).not.toHaveBeenCalled()
    }
  )

  it('sem sessão: 401', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/users/me/catalog-link'
    })
    expect(response.statusCode).toBe(401)
  })

  it('telefone que não vira WhatsApp: 409 PHONE_REQUIRED, nada gravado', async () => {
    // 12 dígitos sem o DDI 55
    const response = await account(Role.RESELLER, '441234567890').call('POST')
    expect(response.statusCode).toBe(409)
    expect(response.json().error).toBe('PHONE_REQUIRED')
    expect(repo.setCode).not.toHaveBeenCalled()
  })
})

describe('código do link fora das respostas de usuário', () => {
  it('o mapper não leva catalogCode para o domínio nem de volta', () => {
    const entity = {
      ...UserMapper.toTypeOrm(makeDomainUser()),
      catalogCode: 'abcdefgh2345'
    }
    const domain = UserMapper.toDomain(entity)
    expect(JSON.stringify(domain)).not.toContain('abcdefgh2345')
    expect(UserMapper.toTypeOrm(domain).catalogCode).toBeUndefined()
  })
})
