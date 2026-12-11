import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { SiteSettings } from '@/modules/site-settings/domain/entities/site-settings.entity'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CaslRuleBuilder } from '@/shared/infra/auth/casl/interfaces/casl-rules.builder'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { AbilityBuilder } from '@casl/ability'
import { Injectable } from '@nestjs/common'

/** Configurações do site: só a administradora lê e edita. */
@Injectable()
export class SiteSettingsCaslRule implements CaslRuleBuilder {
  buildFor(user: UserPayload, builder: AbilityBuilder<AppAbility>) {
    if (user.role === Role.ADMIN) {
      builder.can(Actions.Manage, SiteSettings)
    }
  }
}
