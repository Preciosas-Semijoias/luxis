import { Promotion } from '@/modules/promotion/domain/entities/promotion.entity'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'

/** Promoções: só a administração gerencia (a revendedora vê o preço no catálogo e nos pedidos). */
export class ManagePromotionPolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Manage, Promotion)
  }
}
