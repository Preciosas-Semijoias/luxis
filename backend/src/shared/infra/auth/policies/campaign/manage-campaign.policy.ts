import { Campaign } from '@/modules/campaign/domain/entities/campaign.entity'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'

/** Campanhas: só a administração gerencia. */
export class ManageCampaignPolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Manage, Campaign)
  }
}
