import { Order } from '@/modules/order/domain/entities/order.entity'
import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'

/** Acesso à rota; a posse do pedido (404) é conferida no caso de uso. */
export class UpdateOrderPolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Update, Order)
  }
}
