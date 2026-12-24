import { CustomerAuthService } from '@/modules/customer-auth/application/services/customer-auth.service'
import {
  ArgumentsHost,
  ForbiddenException,
  HttpException
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { AuthService } from '@/modules/auth/application/services/auth.service'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { Password } from '@/modules/user/domain/value-objects/password.vo'
import { AccessAuditService } from '@/shared/infra/audit/access-audit.service'
import { auditContext } from '@/shared/infra/audit/audit-context'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'
import { makeDomainUser } from '../user/user-fixtures'

const ANA = '22222222-2222-4222-8222-222222222222'
const build = (query = jest.fn().mockResolvedValue([])) => {
  const service = new AccessAuditService({
    options: { type: 'postgres' },
    query
  } as never)
  /** Linhas gravadas como objetos, pela ordem das colunas do INSERT. */
  const rows = () =>
    query.mock.calls.map(([, p]) => ({
      action: p[0],
      actorType: p[1],
      actorId: p[2],
      actorName: p[3],
      actorRole: p[4],
      ip: p[5],
      after: p[7] ? JSON.parse(p[7]) : null
    }))
  return { service, query, rows }
}
const at = <T>(ip: string, fn: () => T) =>
  auditContext.run(
    { actorType: 'ANONYMOUS', ip, action: 'POST /auth/login' },
    fn
  )

describe('eventos de acesso', () => {
  it('evento grava quem, o IP e a rota', async () => {
    const { service, rows } = build()
    await at('1.1.1.1', () =>
      service.record({
        action: 'auth.login',
        actorType: 'USER',
        actorId: ANA,
        actorName: 'Ana',
        actorRole: 'ADMIN'
      })
    )
    expect(rows()).toEqual([
      {
        action: 'auth.login',
        actorType: 'USER',
        actorId: ANA,
        actorName: 'Ana',
        actorRole: 'ADMIN',
        ip: '1.1.1.1',
        after: { route: 'POST /auth/login' }
      }
    ])
  })

  it('mil repetições do mesmo IP e rota viram uma linha', async () => {
    const { service, rows, query } = build()
    for (const action of [
      'auth.login_failed',
      'customer.login_failed',
      'access.denied',
      'access.rate_limited'
    ] as const) {
      for (let i = 0; i < 1000; i++) {
        await at('2.2.2.2', () => service.record({ action }))
      }
    }
    expect(query).not.toHaveBeenCalled()
    await service.flush()
    expect(rows().map((r) => [r.action, r.after.count])).toEqual([
      ['auth.login_failed', 1000],
      ['customer.login_failed', 1000],
      ['access.denied', 1000],
      ['access.rate_limited', 1000]
    ])
    await service.flush()
    expect(query).toHaveBeenCalledTimes(4)
  })

  it('muitos IPs diferentes não acumulam sem limite', async () => {
    const { service, query } = build()
    for (let i = 0; i < 1500; i++) {
      await at(`10.0.${i >> 8}.${i & 255}`, () =>
        service.record({ action: 'access.denied' })
      )
    }
    expect(query.mock.calls.length).toBeGreaterThanOrEqual(1000)
  })

  it('falha ao gravar não sobe o erro', async () => {
    const { service } = build(jest.fn().mockRejectedValue(new Error('caiu')))
    await expect(
      service.record({ action: 'auth.login' })
    ).resolves.toBeUndefined()
  })

  describe('login da equipe', () => {
    const SENHA = 'Password123!'
    const login = async (found: boolean, password: string) => {
      const user = makeDomainUser(Role.ADMIN)
      user.passwordHash = await PasswordHash.generate(new Password(SENHA))
      const record = jest.fn()
      const service = new AuthService(
        { findByEmail: async () => (found ? user : null) } as never,
        new JwtService({ secret: 's' }),
        { log: jest.fn(), warn: jest.fn(), error: jest.fn() } as never,
        {} as never,
        {} as never,
        { record } as never
      )
      await service
        .login({ email: 'ana@example.com', password })
        .catch(() => undefined)
      return { user, record }
    }

    it('certo grava quem', async () => {
      const { user, record } = await login(true, SENHA)
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'auth.login',
          actorType: 'USER',
          actorId: user.id
        })
      )
    })

    it('senha errada aponta a conta visada', async () => {
      const { user, record } = await login(true, 'Errada123!')
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'auth.login_failed',
          actorId: user.id
        })
      )
    })

    it('e-mail inexistente não guarda o e-mail', async () => {
      const { record } = await login(false, SENHA)
      expect(record).toHaveBeenCalledWith({ action: 'auth.login_failed' })
    })
  })

  describe('saída da cliente', () => {
    const logout = async (refresh: jest.Mock) => {
      const record = jest.fn()
      const revokeToken = jest.fn()
      const service = new CustomerAuthService(
        {
          refresh,
          revokeToken,
          verifyAccessToken: async () => ({ sub: SUB })
        } as never,
        {} as never,
        { record } as never
      )
      await service.logout(`${SUB}.token`)
      return { record, revokeToken }
    }
    const SUB = '11111111-1111-4111-8111-111111111111'

    it('só grava quem provou ser a dona da sessão', async () => {
      const { record } = await logout(
        jest.fn().mockResolvedValue({ accessToken: 'a' })
      )
      expect(record).toHaveBeenCalledWith({
        action: 'customer.logout',
        actorType: 'CUSTOMER',
        actorId: SUB
      })
    })

    it('token inventado não grava nada, e a saída segue', async () => {
      const { record, revokeToken } = await logout(
        jest.fn().mockRejectedValue(new Error('invalid'))
      )
      expect(record).not.toHaveBeenCalled()
      expect(revokeToken).toHaveBeenCalledWith('token')
    })
  })

  it('id que não é uuid não vai para a coluna', async () => {
    const { service, rows } = build()
    await service.record({ action: 'auth.login', actorId: 'qualquer' })
    expect(rows()[0].actorId).toBeNull()
  })

  it('403 e 429 passam pelo filtro, com quem foi barrado', () => {
    const record = jest.fn()
    const filter = new GlobalExceptionFilter(
      { isProduction: () => true } as never,
      { httpAdapter: { reply: jest.fn() } } as never,
      { record } as never
    )
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({
          url: '/users',
          user: { id: 'u1', name: 'Ana', role: 'RESELLER' }
        }),
        getResponse: () => ({})
      })
    } as unknown as ArgumentsHost

    filter.catch(new ForbiddenException(), host)
    filter.catch(new HttpException('muitas', 429), host)
    filter.catch(new HttpException('outra', 400), host)

    expect(record.mock.calls.map(([e]) => [e.action, e.actorId])).toEqual([
      ['access.denied', 'u1'],
      ['access.rate_limited', 'u1']
    ])
  })
})
