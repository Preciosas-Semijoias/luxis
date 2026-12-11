import { CartRule } from '@/modules/cart-rule/domain/entities/cart-rule.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CaslRuleBuilder } from '@/shared/infra/auth/casl/interfaces/casl-rules.builder'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { AbilityBuilder } from '@casl/ability'
import { Injectable } from '@nestjs/common'

/** Regras de carrinho e cupons: só a administração cria, edita, encerra e lista. */
@Injectable()
export class CartRuleCaslRule implements CaslRuleBuilder {
  buildFor(user: UserPayload, builder: AbilityBuilder<AppAbility>) {
    if (user.role === Role.ADMIN) {
      builder.can(Actions.Manage, CartRule)
    }
  }
}
