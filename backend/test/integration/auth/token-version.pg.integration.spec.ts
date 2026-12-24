import { ValidationPipe } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { ConfigModule as NestConfigModule } from '@nestjs/config'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import {
  FastifyAdapter,
  NestFastifyApplication
} from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import fastifyCookie from '@fastify/cookie'
import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { AuthService } from '@/modules/auth/application/services/auth.service'
import { ApprovePasswordResetRequestUseCase } from '@/modules/auth/application/use-cases/approve-password-reset-request.use-case'
import { ListPasswordResetRequestsUseCase } from '@/modules/auth/application/use-cases/list-password-reset-requests.use-case'
import { RejectPasswordResetRequestUseCase } from '@/modules/auth/application/use-cases/reject-password-reset-request.use-case'
import { RequestPasswordResetUseCase } from '@/modules/auth/application/use-cases/request-password-reset.use-case'
import { ResetPasswordUseCase } from '@/modules/auth/application/use-cases/reset-password.use-case'
import { PasswordResetRequestStatus } from '@/modules/auth/domain/enums/password-reset-request-status.enum'
import { AuthController } from '@/modules/auth/presentation/auth.controller'
import { UpdateUserUseCase } from '@/modules/user/application/use-cases/update-user.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { Password } from '@/modules/user/domain/value-objects/password.vo'
import { AppConfigService } from '@/shared/config/app-config.service'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { JwtStrategy } from '@/shared/infra/auth/jwt/jwt.strategy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { PasswordResetRequestTypeOrmEntity } from '@/shared/infra/persistence/typeorm/auth/password-reset-requests/password-reset-requests.typeorm.entity'
import { PasswordResetRequestTypeOrmRepository } from '@/shared/infra/persistence/typeorm/auth/password-reset-requests/password-reset-requests.typeorm.repository'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { UserTypeOrmRepository } from '@/shared/infra/persistence/typeorm/user/user.typeorm.repository'
import { makeDomainUser } from '../../unit/user/user-fixtures'
import { createMigratedTempDb, pgEnabled } from '../helpers/migrated-temp-db'

/** PRECIOSAS_PG_TEMP_DB=1 DB_PORT=5433 npx jest token-version.pg */
const d = pgEnabled ? describe : describe.skip

const COOKIE = 'preciosas_auth_token'
const OLD = 'Password123!'
const NEW = 'NewPassword123!'

d('versão do token (Postgres real)', () => {
  let ds: DataSource
  let drop: () => Promise<void>
  let app: NestFastifyApplication
  let users: UserTypeOrmRepository
  let resets: PasswordResetRequestTypeOrmRepository
  let jwt: JwtService
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() }

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret'
    process.env.AUTH_COOKIE_NAME = COOKIE
    ;({ ds, drop } = await createMigratedTempDb([]))
    users = new UserTypeOrmRepository(ds.getRepository(UserTypeOrmEntity))
    resets = new PasswordResetRequestTypeOrmRepository(
      ds.getRepository(PasswordResetRequestTypeOrmEntity)
    )
    const unused = { execute: jest.fn() }
    const moduleRef = await Test.createTestingModule({
      imports: [
        NestConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PassportModule,
        JwtModule.register({
          secret: 'test-jwt-secret',
          signOptions: { expiresIn: '1d' }
        })
      ],
      controllers: [AuthController],
      providers: [
        AppConfigService,
        AuthService,
        JwtStrategy,
        JwtAuthGuard,
        PoliciesGuard,
        Reflector,
        ResetPasswordUseCase,
        { provide: RequestPasswordResetUseCase, useValue: unused },
        { provide: ListPasswordResetRequestsUseCase, useValue: unused },
        { provide: ApprovePasswordResetRequestUseCase, useValue: unused },
        { provide: RejectPasswordResetRequestUseCase, useValue: unused },
        { provide: CustomLogger, useValue: logger },
        {
          provide: 'CaslAbilityFactory',
          useValue: { createForUser: () => ({ can: () => true }) }
        },
        { provide: 'UserRepository', useValue: users },
        { provide: 'PasswordResetRequestRepository', useValue: resets },
        { provide: 'EmailService', useValue: {} }
      ]
    }).compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter()
    )
    await app.register(fastifyCookie)
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true
      })
    )
    await app.init()
    jwt = moduleRef.get(JwtService)
  }, 60_000)

  afterAll(async () => {
    await app?.close()
    await drop?.()
  })

  async function seed() {
    const user = makeDomainUser(Role.RESELLER)
    user.passwordHash = await PasswordHash.generate(new Password(OLD))
    await users.create(user)
    return user
  }

  const post = (url: string, payload?: object, cookie?: string) =>
    app.inject({
      method: 'POST',
      url,
      headers: {
        ...(payload ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {})
      },
      payload: payload ? JSON.stringify(payload) : undefined
    })

  const cookieOf = (response: Awaited<ReturnType<typeof post>>) =>
    String(response.headers['set-cookie']).split(';')[0]

  async function login(email: string, password = OLD) {
    const response = await post('/auth/login', { email, password })
    expect(response.statusCode).toBe(204)
    return cookieOf(response)
  }

  const verify = async (cookie: string) =>
    (await post('/auth/verify', undefined, cookie)).statusCode

  const change = (cookie: string, body: object) =>
    post('/auth/change-password', body, cookie)

  const version = async (id: UUID) => (await users.findById(id))!.tokenVersion

  it('sem a senha atual, ou com ela errada, nada muda', async () => {
    const user = await seed()
    const cookie = await login(user.email.getValue())

    const missing = await change(cookie, { newPassword: NEW })
    expect(missing.statusCode).toBe(400)
    const wrong = await change(cookie, {
      currentPassword: 'Errada123!abc',
      newPassword: NEW
    })
    expect(wrong.statusCode).toBe(400)
    expect(wrong.json().message).toBe('Senha atual incorreta.')

    expect(await version(user.id)).toBe(0)
    expect(await verify(cookie)).toBe(200)
    await login(user.email.getValue(), OLD)
  })

  it('trocar a senha encerra as outras sessões e mantém a atual', async () => {
    const user = await seed()
    const here = await login(user.email.getValue())
    const elsewhere = await login(user.email.getValue())

    const response = await change(here, {
      currentPassword: OLD,
      newPassword: NEW
    })
    expect(response.statusCode).toBe(204)
    const renewed = cookieOf(response)
    expect(renewed.startsWith(`${COOKIE}=`)).toBe(true)

    expect(await verify(renewed)).toBe(200)
    expect(await verify(here)).toBe(401)
    expect(await verify(elsewhere)).toBe(401)
    // Rota protegida pelo JwtStrategy, não só o /verify.
    const guarded = await change(elsewhere, {
      currentPassword: NEW,
      newPassword: OLD
    })
    expect(guarded.statusCode).toBe(401)
  })

  it('token sem a claim vale enquanto a versão for 0', async () => {
    const user = await seed()
    const legacy = `${COOKIE}=${jwt.sign({ sub: user.id })}`
    expect(await verify(legacy)).toBe(200)
    await users.bumpTokenVersion(user.id)
    expect(await verify(legacy)).toBe(401)
  })

  it('gravar a usuária com dados antigos não recua a versão', async () => {
    const user = await seed()
    const stale = (await users.findById(user.id))!
    expect(await users.bumpTokenVersion(user.id)).toBe(1)
    await users.update(stale)
    expect(await version(user.id)).toBe(1)
  })

  it('redefinição por link aprovado encerra as sessões', async () => {
    const user = await seed()
    const cookie = await login(user.email.getValue())
    const token = randomUUID()
    await ds.getRepository(PasswordResetRequestTypeOrmEntity).save({
      id: randomUUID(),
      userId: user.id,
      email: user.email.getValue(),
      username: 'Teste',
      phone: user.phone.getValue(),
      token,
      status: PasswordResetRequestStatus.APPROVED,
      approvedAt: new Date(),
      createdAt: new Date()
    } as never)

    const response = await post('/auth/reset-password', {
      token,
      newPassword: NEW
    })
    expect(response.statusCode).toBe(204)
    expect(await verify(cookie)).toBe(401)
  })

  it('senha alterada pela administração encerra as sessões; a própria é recusada', async () => {
    const user = await seed()
    const cookie = await login(user.email.getValue())
    const useCase = new UpdateUserUseCase(users, {} as never, resets)

    await expect(
      useCase.execute(user.id, { password: NEW }, {
        id: user.id,
        role: Role.ADMIN
      } as never)
    ).rejects.toThrow('senha atual')
    expect(await verify(cookie)).toBe(200)

    await useCase.execute(user.id, { password: NEW }, {
      id: randomUUID(),
      role: Role.ADMIN
    } as never)
    expect(await verify(cookie)).toBe(401)
  })
})
