import 'reflect-metadata'
import { GetOrderKpiSummaryUseCase } from '@/modules/kpi/admin/application/use-cases/order/get-order-kpi-summary-kpi.use-case'
import { GetOrdersByResellerUseCase } from '@/modules/kpi/admin/application/use-cases/order/get-orders-by-reseller-kpi.use-case'
import { AdminOrderKpiController } from '@/modules/kpi/admin/presentation/order-kpi.controller'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { AdminKpiCaslRule } from '@/shared/infra/auth/casl/rules/admin-kpi.rules'
import { AdminKpiControllerGuard } from '@/shared/infra/auth/guards/admin-kpi-controller.guard'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { makeUser } from '../helpers/stock-fixtures'

describe('KPIs de orders (admin)', () => {
  it('os casos de uso delegam ao repositório com o período', async () => {
    const repo = {
      summary: jest.fn().mockResolvedValue({ totalOrders: 3 }),
      byReseller: jest.fn().mockResolvedValue([])
    }
    const period = {
      start: new Date('2026-01-01'),
      end: new Date('2026-02-01')
    }
    await expect(
      new GetOrderKpiSummaryUseCase(repo as never).execute(period)
    ).resolves.toEqual({ totalOrders: 3 })
    await expect(
      new GetOrdersByResellerUseCase(repo as never).execute(period)
    ).resolves.toEqual([])
    expect(repo.summary).toHaveBeenCalledWith(period)
    expect(repo.byReseller).toHaveBeenCalledWith(period)
  })

  it('o controller exige JWT e a regra admin-kpi (revendedora e assistente barradas)', () => {
    const guards: unknown[] =
      Reflect.getMetadata('__guards__', AdminOrderKpiController) ?? []
    expect(guards).toEqual([JwtAuthGuard, AdminKpiControllerGuard])

    const guard = new AdminKpiControllerGuard(
      new CaslAbilityFactory([new AdminKpiCaslRule()])
    )
    const run = (role: Role) =>
      guard.canActivate({
        switchToHttp: () => ({ getRequest: () => ({ user: makeUser(role) }) })
      } as never)
    expect(run(Role.ADMIN)).toBe(true)
    expect(() => run(Role.RESELLER)).toThrow()
    expect(() => run(Role.ASSISTANT)).toThrow()
  })
})
