import { SaleController } from '@/modules/sale/presentation/sale.controller'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { SaleCaslRule } from '@/shared/infra/auth/casl/rules/sale.rules'
import { CHECK_POLICIES_KEY } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { Reflector } from '@nestjs/core'
import { makeUser } from '../helpers/stock-fixtures'

const guard = new PoliciesGuard(
  new Reflector(),
  new CaslAbilityFactory([new SaleCaslRule()])
)

const allows = (handler: keyof SaleController, role: Role) =>
  guard.canActivate({
    getHandler: () => SaleController.prototype[handler],
    getClass: () => SaleController,
    switchToHttp: () => ({ getRequest: () => ({ user: makeUser(role) }) })
  } as never)

describe('políticas das rotas de venda', () => {
  it('assistente não confirma venda (403)', async () => {
    await expect(allows('confirmSale', Role.ASSISTANT)).resolves.toBe(false)
  })

  it.each([Role.ADMIN, Role.RESELLER])('%s confirma venda', async (role) => {
    await expect(allows('confirmSale', role)).resolves.toBe(true)
  })

  it('toda rota de venda declara política (o guard libera rota sem nenhuma)', () => {
    const missing = Object.getOwnPropertyNames(SaleController.prototype).filter(
      (name) => {
        const handler = SaleController.prototype[name as keyof SaleController]
        return (
          name !== 'constructor' &&
          !Reflect.getMetadata(CHECK_POLICIES_KEY, handler)?.length
        )
      }
    )
    expect(missing).toEqual([])
  })
})
