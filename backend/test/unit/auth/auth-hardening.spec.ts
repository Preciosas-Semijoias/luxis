import { createHash, randomUUID, UUID } from 'crypto'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { AuthService } from '@/modules/auth/application/services/auth.service'
import { ResetPasswordUseCase } from '@/modules/auth/application/use-cases/reset-password.use-case'
import { PasswordResetRequestStatus } from '@/modules/auth/domain/enums/password-reset-request-status.enum'
import { AuthController } from '@/modules/auth/presentation/auth.controller'
import { CreateUserDto } from '@/modules/user/application/dtos/create-user.dto'
import { UpdateUserDto } from '@/modules/user/application/dtos/update-user.dto'
import { UpdateUserUseCase } from '@/modules/user/application/use-cases/update-user.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { Password } from '@/modules/user/domain/value-objects/password.vo'
import { UserController } from '@/modules/user/presentation/user.controller'
import { JwtStrategy } from '@/shared/infra/auth/jwt/jwt.strategy'
import { makeDomainUser } from '../user/user-fixtures'

const SENHA = 'Password123!'
const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex')

const logger = () => ({ log: jest.fn(), warn: jest.fn(), error: jest.fn() })
const logged = (log: ReturnType<typeof logger>) =>
  JSON.stringify([
    log.log.mock.calls,
    log.warn.mock.calls,
    log.error.mock.calls
  ])

const repoOf = (user: ReturnType<typeof makeDomainUser> | null) => ({
  findById: jest.fn().mockResolvedValue(user),
  findByEmail: jest.fn().mockResolvedValue(user),
  update: jest.fn(async (u) => u),
  bumpTokenVersion: jest.fn().mockResolvedValue(1)
})

describe('JwtStrategy: papel e status vêm do banco', () => {
  const config = {
    getAuthCookieName: () => 'c',
    getJwtSecret: () => 's'
  }
  const payload = (sub: UUID) => ({
    sub,
    email: 'x@preciosas.dev',
    role: Role.ADMIN,
    status: UserStatus.ACTIVE,
    name: 'X'
  })
  const strategy = (user: ReturnType<typeof makeDomainUser> | null) =>
    new JwtStrategy(config as never, repoOf(user) as never)

  it('conta rebaixada perde o papel do token', async () => {
    const user = makeDomainUser(Role.RESELLER)
    const result = await strategy(user).validate(payload(user.id))
    expect(result.role).toBe(Role.RESELLER)
  })

  it.each([UserStatus.DISABLED, UserStatus.PENDING])(
    'conta %s é recusada',
    async (status) => {
      const user = makeDomainUser(Role.ADMIN)
      user.status = status
      await expect(strategy(user).validate(payload(user.id))).rejects.toThrow(
        'Sessão inválida'
      )
    }
  )

  it('conta excluída e token sem sub são recusados', async () => {
    await expect(
      strategy(null).validate(payload(randomUUID()))
    ).rejects.toThrow('Sessão inválida')
    await expect(
      strategy(makeDomainUser()).validate(payload(undefined as never))
    ).rejects.toThrow('Sessão inválida')
  })
})

describe('PasswordHash', () => {
  it('usa scrypt com sal por usuário', async () => {
    const a = await PasswordHash.generate(new Password(SENHA))
    const b = await PasswordHash.generate(new Password(SENHA))
    expect(a.getValue()).toMatch(/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{64}$/)
    expect(a.getValue()).not.toBe(b.getValue())
    expect(await a.matches(new Password(SENHA))).toBe(true)
    expect(await a.matches(new Password('Outra123!abc'))).toBe(false)
    expect(a.needsRehash()).toBe(false)
  })

  it('reconhece o SHA-256 antigo e pede regravação', async () => {
    const legacy = new PasswordHash(sha256(SENHA))
    expect(await legacy.matches(new Password(SENHA))).toBe(true)
    expect(await legacy.matches(new Password('Outra123!abc'))).toBe(false)
    expect(legacy.needsRehash()).toBe(true)
  })
})

describe('AuthService', () => {
  const build = (user: ReturnType<typeof makeDomainUser> | null) => {
    const users = repoOf(user)
    const log = logger()
    const resets = { closeOpenByUserId: jest.fn() }
    const service = new AuthService(
      users as never,
      { sign: () => 'token' } as never,
      log as never,
      {} as never,
      resets as never
    )
    return { service, users, log, resets }
  }

  it('login com hash antigo funciona e regrava no formato novo', async () => {
    const user = makeDomainUser()
    user.passwordHash = new PasswordHash(sha256(SENHA))
    const { service, users } = build(user)

    await service.login({ email: user.email.getValue(), password: SENHA })

    expect(users.update).toHaveBeenCalledTimes(1)
    expect(user.passwordHash.getValue()).toMatch(/^scrypt\$/)
    await service.login({ email: user.email.getValue(), password: SENHA })
    expect(users.update).toHaveBeenCalledTimes(1)
  })

  it('falhas de login não registram o e-mail', async () => {
    const user = makeDomainUser()
    user.passwordHash = new PasswordHash(sha256(SENHA))
    const email = user.email.getValue()

    const wrong = build(user)
    await expect(
      wrong.service.login({ email, password: 'Outra123!abc' })
    ).rejects.toThrow('E-mail ou senha incorretos.')
    const unknown = build(null)
    await expect(
      unknown.service.login({ email, password: SENHA })
    ).rejects.toThrow('E-mail ou senha incorretos.')
    user.status = UserStatus.DISABLED
    const disabled = build(user)
    await expect(
      disabled.service.login({ email, password: SENHA })
    ).rejects.toThrow('desativado')

    for (const { log, users } of [wrong, unknown, disabled]) {
      expect(logged(log)).not.toContain(email)
      expect(users.update).not.toHaveBeenCalled()
    }
  })

  it('trocar a senha encerra os pedidos de redefinição abertos', async () => {
    const user = makeDomainUser()
    const { service, resets, log } = build(user)
    user.passwordHash = new PasswordHash(sha256(SENHA))
    await service.changePassword(user.id, SENHA, 'NovaSenha123!')
    expect(resets.closeOpenByUserId).toHaveBeenCalledWith(user.id)
    expect(logged(log)).not.toContain(user.email.getValue())
  })

  it('administração trocar a senha também encerra os pedidos', async () => {
    const user = makeDomainUser()
    const resets = { closeOpenByUserId: jest.fn() }
    const useCase = new UpdateUserUseCase(
      repoOf(user) as never,
      {} as never,
      resets as never
    )
    const admin = { id: randomUUID(), role: Role.ADMIN } as never

    await useCase.execute(user.id, { city: 'Outra' }, admin)
    expect(resets.closeOpenByUserId).not.toHaveBeenCalled()

    await useCase.execute(user.id, { password: SENHA }, admin)
    expect(resets.closeOpenByUserId).toHaveBeenCalledWith(user.id)
  })
})

describe('link de redefinição aprovado', () => {
  const HOUR = 3_600_000
  const build = (approvedAt?: Date) => {
    const user = makeDomainUser()
    const request = {
      userId: user.id,
      status: PasswordResetRequestStatus.APPROVED,
      approvedAt
    }
    const requests = {
      findByToken: jest.fn().mockResolvedValue(request),
      update: jest.fn(),
      closeOpenByUserId: jest.fn()
    }
    const users = repoOf(user)
    const log = logger()
    const useCase = new ResetPasswordUseCase(
      requests as never,
      users as never,
      log as never
    )
    return { useCase, user, users, requests, log }
  }

  it.each([
    ['há mais de 24 h', new Date(Date.now() - 25 * HOUR)],
    ['sem data de aprovação', undefined]
  ])('aprovado %s é recusado', async (_label, approvedAt) => {
    const { useCase, users } = build(approvedAt)
    await expect(useCase.execute('t', SENHA)).rejects.toThrow('vencido')
    expect(users.update).not.toHaveBeenCalled()
  })

  it('dentro do prazo troca a senha e encerra os outros pedidos', async () => {
    const { useCase, user, requests, log } = build(
      new Date(Date.now() - 23 * HOUR)
    )
    await useCase.execute('t', SENHA)
    expect(await user.passwordHash.matches(new Password(SENHA))).toBe(true)
    expect(requests.closeOpenByUserId).toHaveBeenCalledWith(user.id)
    expect(logged(log)).not.toContain(user.email.getValue())
  })
})

describe('superfície HTTP', () => {
  it('não há mais página de redefinição servida pelo backend', () => {
    const paths = Object.getOwnPropertyNames(AuthController.prototype).map(
      (name) =>
        String(
          Reflect.getMetadata('path', (AuthController.prototype as any)[name])
        )
    )
    expect(paths.filter((p) => p.startsWith('reset-password-page'))).toEqual([])
  })

  it('o cadastro público tem limite próprio', () => {
    expect(
      Reflect.getMetadata(
        'THROTTLER:LIMITdefault',
        UserController.prototype.create
      )
    ).toBeDefined()
  })

  const huge = 'a'.repeat(5000)
  it.each([
    'email',
    'password',
    'street',
    'complement',
    'neighborhood',
    'city',
    'country',
    'postalCode',
    'phone'
  ])('%s gigante é recusado no cadastro e na edição', async (field) => {
    for (const Dto of [CreateUserDto, UpdateUserDto] as (new () => object)[]) {
      const errors = await validate(
        plainToInstance(Dto, { [field]: huge }) as object
      )
      const error = errors.find((e) => e.property === field)
      expect(Object.keys(error?.constraints ?? {})).toContain('maxLength')
    }
  })
})

describe('versão do token', () => {
  const strategyFor = (version: number) => {
    const user = makeDomainUser()
    user.tokenVersion = version
    const strategy = new JwtStrategy(
      { getAuthCookieName: () => 'c', getJwtSecret: () => 's' } as never,
      repoOf(user) as never
    )
    return (ver?: number) =>
      strategy.validate({ sub: user.id, ver } as never).then(() => 'ok')
  }

  it('claim ausente vale 0', async () => {
    await expect(strategyFor(0)(undefined)).resolves.toBe('ok')
    await expect(strategyFor(1)(undefined)).rejects.toThrow('Sessão inválida')
  })

  it('só a versão atual passa', async () => {
    await expect(strategyFor(2)(2)).resolves.toBe('ok')
    await expect(strategyFor(2)(1)).rejects.toThrow('Sessão inválida')
  })

  it('a versão não sai nas respostas', () => {
    expect(JSON.stringify(makeDomainUser())).not.toContain('tokenVersion')
  })
})
