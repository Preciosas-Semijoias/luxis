import { User } from '@/modules/user/domain/entities/user.entity'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'

/**
 * Ligar/desligar o próprio opt-in. A regra CASL da revendedora só permite
 * atualizar o próprio usuário; o caso de uso ainda exige o papel RESELLER.
 */
export class UpdateOrdersOptInPolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Update, User)
  }
}
