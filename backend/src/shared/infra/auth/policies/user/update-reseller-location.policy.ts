import { User } from '@/modules/user/domain/entities/user.entity'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'

/** Ajustar a localização de uma revendedora: só quem gerencia usuários (ADMIN). */
export class UpdateResellerLocationPolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Manage, User)
  }
}
