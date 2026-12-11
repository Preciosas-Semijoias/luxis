import { HttpException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { AuthRateLimiter } from '@/modules/customer-auth/application/services/auth-rate-limiter'
import { PublicOrderController } from '@/modules/order/presentation/public-order.controller'
import { CustomerDailyLimitGuard } from '@/shared/infra/auth/customer/customer-daily-limit.guard'

const makeGuard = (orders = 3) =>
  new CustomerDailyLimitGuard(new Reflector(), new AuthRateLimiter(), {
    getOrdersPerCustomerPerDay: () => orders,
    getCepChangesPerCustomerPerDay: () => 5
  } as never)

const ctx = (sub: string | undefined, body: object = {}) => {
  const header = jest.fn()
  return {
    header,
    context: {
      getHandler: () => PublicOrderController.prototype.create,
      switchToHttp: () => ({
        getRequest: () => ({ customer: sub ? { sub } : undefined, body }),
        getResponse: () => ({ header })
      })
    } as never
  }
}

describe('limite diário de pedidos por cliente', () => {
  afterEach(() => jest.restoreAllMocks())

  it('a criação de pedido tem o limite diário registrado no handler', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      PublicOrderController.prototype.create
    ) as unknown[]
    expect(guards).toContain(CustomerDailyLimitGuard)
  })

  it('passa até o limite e responde 429 genérico com Retry-After depois dele', () => {
    const guard = makeGuard(3)
    for (let i = 0; i < 3; i++) {
      expect(guard.canActivate(ctx('sub-1').context)).toBe(true)
    }
    const blocked = ctx('sub-1')
    let error: HttpException | undefined
    try {
      guard.canActivate(blocked.context)
    } catch (e) {
      error = e as HttpException
    }
    expect(error?.getStatus()).toBe(429)
    expect(error?.message).toBe(
      'Muitas tentativas. Tente novamente mais tarde.'
    )
    expect(blocked.header).toHaveBeenCalledWith(
      'Retry-After',
      expect.stringMatching(/^\d+$/)
    )
    // outra cliente não é afetada
    expect(guard.canActivate(ctx('sub-2').context)).toBe(true)
  })

  it('a janela é de um dia', () => {
    const guard = makeGuard(1)
    const now = Date.now()
    expect(guard.canActivate(ctx('sub-1').context)).toBe(true)
    expect(() => guard.canActivate(ctx('sub-1').context)).toThrow(HttpException)
    jest.spyOn(Date, 'now').mockReturnValue(now + 25 * 3_600_000)
    expect(guard.canActivate(ctx('sub-1').context)).toBe(true)
  })

  it('sem cliente na requisição o guard não decide (o guard de cliente responde 401)', () => {
    expect(makeGuard(1).canActivate(ctx(undefined).context)).toBe(true)
  })
})
