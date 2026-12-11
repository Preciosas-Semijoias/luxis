import { AbilityBuilder } from '@casl/ability'
import { Campaign } from '@/modules/campaign/domain/entities/campaign.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CampaignCaslRule } from '@/shared/infra/auth/casl/rules/campaign.rules'
import { Ability } from '@casl/ability'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { ManageCampaignPolicy } from '@/shared/infra/auth/policies/campaign/manage-campaign.policy'

const abilityFor = (role: Role) => {
  const builder = new AbilityBuilder<AppAbility>(Ability)
  new CampaignCaslRule().buildFor({ id: 'u', role } as never, builder)
  return builder.build({
    detectSubjectType: (i) => i.constructor as never
  }) as AppAbility
}

describe('campanha: só a administração gerencia', () => {
  it('admin pode', () => {
    const a = abilityFor(Role.ADMIN)
    expect(a.can(Actions.Manage, Campaign)).toBe(true)
    expect(new ManageCampaignPolicy().handle(a)).toBe(true)
  })
  it('revendedora não', () => {
    const a = abilityFor(Role.RESELLER)
    expect(a.can(Actions.Manage, Campaign)).toBe(false)
    expect(new ManageCampaignPolicy().handle(a)).toBe(false)
  })
})
