import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { OrderDetailDto } from '@/modules/order/application/dtos/order.dto'
import { GetOrderUseCase } from '@/modules/order/application/use-cases/get-order.use-case'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

@Injectable()
export class SetOrderItemAvailabilityUseCase {
  constructor(
    @Inject(ORDER_REPOSITORY)
    private readonly orders: OrderRepository,
    private readonly getOrder: GetOrderUseCase
  ) {}

  /**
   * Conferência de um item: só a dona do pedido ou a administração (de outra
   * revendedora, da administração ou inexistente, o MESMO 404 do detalhe).
   * Item que não é do pedido também dá 404. Muda só `availability` e devolve
   * o detalhe atualizado.
   */
  async execute(
    user: UserPayload,
    orderId: string,
    itemId: string,
    availability: OrderItemAvailability
  ): Promise<OrderDetailDto> {
    const order = await this.orders.findById(orderId)
    if (
      !order ||
      (user.role === Role.RESELLER && order.resellerId !== user.id) ||
      !order.items.some((i) => i.id === itemId)
    ) {
      throw new NotFoundException('Order not found')
    }
    const changed = await this.orders.setItemAvailability(
      orderId,
      itemId,
      availability
    )
    if (!changed) throw new NotFoundException('Order not found')
    return this.getOrder.execute(user, orderId)
  }
}
