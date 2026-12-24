import { UserController } from '@/modules/user/presentation/user.controller'
import { JwtService } from '@nestjs/jwt'
import { AuthService } from '@/modules/auth/application/services/auth.service'
import { RequestPasswordResetUseCase } from '@/modules/auth/application/use-cases/request-password-reset.use-case'
import { PasswordResetRequestStatus } from '@/modules/auth/domain/enums/password-reset-request-status.enum'
import { UpdateCustomerUseCase } from '@/modules/customer/application/use-cases/update-customer.use-case'
import { CreateUserUseCase } from '@/modules/user/application/use-cases/create-user.use-case'
import { UpdateUserUseCase } from '@/modules/user/application/use-cases/update-user.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { Password } from '@/modules/user/domain/value-objects/password.vo'
import { makeDomainUser } from '../user/user-fixtures'

const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() } as never
const SENHA = 'Password123!'

describe('logout encerra a sessão no servidor', () => {
  const jwt = new JwtService({ secret: 's' })
  const build = (user: ReturnType<typeof makeDomainUser>) => {
    const repo = {
      findById: jest.fn().mockResolvedValue(user),
      bumpTokenVersion: jest.fn()
    }
    const service = new AuthService(
      repo as never,
      jwt,
      logger,
      {} as never,
      {} as never
    )
    return { service, repo }
  }

  it('token válido invalida as sessões da conta', async () => {
    const user = makeDomainUser(Role.RESELLER)
    const { service, repo } = build(user)
    await service.logout(jwt.sign({ sub: user.id, ver: 0 }))
    expect(repo.bumpTokenVersion).toHaveBeenCalledWith(user.id)
  })

  it.each([undefined, 'lixo'])('token %s não faz nada', async (token) => {
    const { service, repo } = build(makeDomainUser())
    await service.logout(token)
    expect(repo.bumpTokenVersion).not.toHaveBeenCalled()
  })

  it('token já revogado não derruba a sessão nova', async () => {
    const user = makeDomainUser(Role.RESELLER)
    user.tokenVersion = 3
    const { service, repo } = build(user)
    await service.logout(jwt.sign({ sub: user.id, ver: 2 }))
    expect(repo.bumpTokenVersion).not.toHaveBeenCalled()
  })
})

describe('cadastro público não revela quem já tem conta', () => {
  const input = {
    name: 'Maria',
    surname: 'Silva',
    phone: '+5511999999999',
    email: 'maria@example.com',
    password: SENHA,
    street: 'Rua A',
    number: 1,
    neighborhood: 'Centro',
    city: 'São Paulo',
    federativeUnit: 'SP',
    postalCode: '01001000',
    country: 'Brasil'
  } as never

  it('e-mail repetido responde como novo e não grava', async () => {
    const repo = {
      findByEmail: jest.fn().mockResolvedValue(makeDomainUser()),
      create: jest.fn()
    }
    const user = await new CreateUserUseCase(repo as never).execute(input)
    expect(user.email.getValue()).toBe('maria@example.com')
    expect(repo.create).not.toHaveBeenCalled()
  })
})

describe('pedido de nova senha', () => {
  it('reaproveita o pedido pendente da conta', async () => {
    const user = makeDomainUser()
    const pending = { userId: user.id, token: 't' }
    const requests = {
      findByStatus: jest.fn().mockResolvedValue([pending]),
      create: jest.fn()
    }
    const result = await new RequestPasswordResetUseCase(
      requests as never,
      { findByEmail: jest.fn().mockResolvedValue(user) } as never,
      logger
    ).execute(user.email.getValue())
    expect(result).toBe(pending)
    expect(requests.create).not.toHaveBeenCalled()
    expect(requests.findByStatus).toHaveBeenCalledWith(
      PasswordResetRequestStatus.PENDING
    )
  })
})

describe('trocar e-mail ou telefone da própria conta pede a senha', () => {
  const build = async () => {
    const user = makeDomainUser(Role.RESELLER)
    user.passwordHash = await PasswordHash.generate(new Password(SENHA))
    const repo = {
      findById: jest.fn().mockResolvedValue(user),
      update: jest.fn(async (u) => u),
      bumpTokenVersion: jest.fn()
    }
    const audit = { record: jest.fn() }
    const useCase = new UpdateUserUseCase(
      repo as never,
      { resolve: jest.fn() } as never,
      {} as never,
      audit as never
    )
    const self = { id: user.id, role: Role.RESELLER } as never
    return { user, repo, useCase, self, audit }
  }

  it.each([{ email: 'outro@example.com' }, { phone: '+5511988887777' }])(
    'sem a senha, %o é recusado',
    async (change) => {
      const { user, repo, useCase, self } = await build()
      await expect(useCase.execute(user.id, change, self)).rejects.toThrow(
        'senha atual'
      )
      await expect(
        useCase.execute(
          user.id,
          { ...change, currentPassword: 'Errada123!' },
          self
        )
      ).rejects.toThrow('Senha atual incorreta')
      expect(repo.update).not.toHaveBeenCalled()
    }
  )

  it('senha errada entra no histórico', async () => {
    const { user, useCase, self, audit } = await build()
    await useCase
      .execute(
        user.id,
        { email: 'outro@example.com', currentPassword: 'Errada123!' },
        self
      )
      .catch(() => undefined)
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.wrong_password' })
    )
  })

  it.each([
    [{ currentPassword: 'x' }, 5],
    [{ name: 'Ana' }, undefined]
  ])('PATCH /users/:id com %o tem o limite certo', async (body, expected) => {
    const limit = Reflect.getMetadata(
      'THROTTLER:LIMITdefault',
      UserController.prototype.update
    )
    const context = {
      switchToHttp: () => ({ getRequest: () => ({ body }) })
    }
    expect(await limit(context)).toBe(expected ?? 300)
  })

  it('com a senha certa troca; sem mudar o contato não pede', async () => {
    const { user, repo, useCase, self } = await build()
    await useCase.execute(
      user.id,
      { email: user.email.getValue(), phone: user.phone.getValue() },
      self
    )
    await useCase.execute(
      user.id,
      { email: 'outro@example.com', currentPassword: SENHA },
      self
    )
    expect(repo.update).toHaveBeenCalledTimes(2)
  })
})

describe('contato de quem tem conta no site', () => {
  it('a revendedora não altera', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValue({ cognitoSub: 'abc' }),
      update: jest.fn()
    }
    const useCase = new UpdateCustomerUseCase(
      repo as never,
      {
        getPortfolio: jest.fn().mockResolvedValue({ hasCustomer: () => true })
      } as never
    )
    await expect(
      useCase.execute('c' as never, { name: 'X' }, {
        id: 'r',
        role: Role.RESELLER
      } as never)
    ).rejects.toThrow('conta no site')
    expect(repo.update).not.toHaveBeenCalled()
  })
})
