import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { ProductModelCaslRule } from '@/shared/infra/auth/casl/rules/product-model.rules'
import { ManageProductModelCatalogPolicy } from '@/shared/infra/auth/policies/product-model/manage-product-model-catalog.policy'
import { UpdateProductModelPolicy } from '@/shared/infra/auth/policies/product-model/update-product-model.policy'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const abilityOf = (role: Role) =>
  new CaslAbilityFactory([new ProductModelCaslRule()]).createForUser({
    id: 'u-1',
    email: 'u@preciosas.dev',
    role
  } as unknown as UserPayload)

describe('ManageProductModelCatalogPolicy', () => {
  const policy = new ManageProductModelCatalogPolicy()

  it('admin pode gerenciar a publicação do catálogo', () => {
    expect(policy.handle(abilityOf(Role.ADMIN))).toBe(true)
  })

  it('assistente e revendedora não podem', () => {
    expect(policy.handle(abilityOf(Role.ASSISTANT))).toBe(false)
    expect(policy.handle(abilityOf(Role.RESELLER))).toBe(false)
  })

  it('a política de atualização comum continua liberada à assistente', () => {
    expect(
      new UpdateProductModelPolicy().handle(abilityOf(Role.ASSISTANT))
    ).toBe(true)
  })
})
