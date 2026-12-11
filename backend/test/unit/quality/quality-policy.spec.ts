import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { QualityCaslRule } from '@/shared/infra/auth/casl/rules/quality.rules'
import { ManageQualityPolicy } from '@/shared/infra/auth/policies/quality/manage-quality.policy'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const abilityOf = (role: Role) =>
  new CaslAbilityFactory([new QualityCaslRule()]).createForUser({
    id: 'u-1',
    email: 'u@preciosas.dev',
    role
  } as unknown as UserPayload)

describe('ManageQualityPolicy', () => {
  const policy = new ManageQualityPolicy()

  it('admin e assistente gerenciam qualidade', () => {
    expect(policy.handle(abilityOf(Role.ADMIN))).toBe(true)
    expect(policy.handle(abilityOf(Role.ASSISTANT))).toBe(true)
  })

  it('revendedora não tem acesso', () => {
    expect(policy.handle(abilityOf(Role.RESELLER))).toBe(false)
  })
})
