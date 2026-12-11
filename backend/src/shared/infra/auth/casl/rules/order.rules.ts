import { Order } from '@/modules/order/domain/entities/order.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CaslRuleBuilder } from '@/shared/infra/auth/casl/interfaces/casl-rules.builder'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { AbilityBuilder } from '@casl/ability'
import { Injectable } from '@nestjs/common'

/**
 * Pedidos: a administração gerencia todos; a revendedora lê e atualiza só os
 * próprios (`resellerId` = ela). Assistente e demais papéis: nada.
 */
@Injectable()
export class OrderCaslRule implements CaslRuleBuilder {
  buildFor(user: UserPayload, builder: AbilityBuilder<AppAbility>) {
    const { can } = builder

    switch (user.role) {
      case Role.ADMIN:
        can(Actions.Manage, Order)
        break
      case Role.RESELLER:
        can(Actions.Read, Order, { resellerId: user.id })
        can(Actions.Update, Order, { resellerId: user.id })
        break
    }
  }
}
