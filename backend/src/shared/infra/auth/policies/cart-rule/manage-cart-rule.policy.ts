import { CartRule } from '@/modules/cart-rule/domain/entities/cart-rule.entity'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'

/** Regras de carrinho e cupons: só a administração gerencia. */
export class ManageCartRulePolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Manage, CartRule)
  }
}
