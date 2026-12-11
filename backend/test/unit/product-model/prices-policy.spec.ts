import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { ProductModelCaslRule } from '@/shared/infra/auth/casl/rules/product-model.rules'
import { ReadProductModelPricesPolicy } from '@/shared/infra/auth/policies/product-model/read-product-model-prices.policy'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const abilityOf = (role: Role) =>
  new CaslAbilityFactory([new ProductModelCaslRule()]).createForUser({
    id: 'u-1',
    email: 'u@preciosas.dev',
    role
  } as unknown as UserPayload)

describe('ReadProductModelPricesPolicy', () => {
  const policy = new ReadProductModelPricesPolicy()

  it('admin e assistente veem o detalhe de preços', () => {
    expect(policy.handle(abilityOf(Role.ADMIN))).toBe(true)
    expect(policy.handle(abilityOf(Role.ASSISTANT))).toBe(true)
  })

  it('revendedora não vê', () => {
    expect(policy.handle(abilityOf(Role.RESELLER))).toBe(false)
  })
})
