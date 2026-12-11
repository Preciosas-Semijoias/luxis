import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'
import { SiteSettings } from '@/modules/site-settings/domain/entities/site-settings.entity'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { Injectable } from '@nestjs/common'

@Injectable()
export class UpdateSiteSettingsPolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Update, SiteSettings)
  }
}
