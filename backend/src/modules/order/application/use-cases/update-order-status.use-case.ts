import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { UUID } from 'crypto'
import {
  OrderStatusResponseDto,
  SETTABLE_ORDER_STATUSES
} from '@/modules/order/application/dtos/order.dto'
import { CustomerPortfolioService } from '@/modules/customer-portfolio/application/services/customer-portfolio.service'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'
import {
  canTransition,
  isHandledStatus
} from '@/modules/order/domain/services/order-status'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

@Injectable()
export class UpdateOrderStatusUseCase {
  constructor(
    @Inject(ORDER_REPOSITORY)
    private readonly orders: OrderRepository,
    @Inject('CustomerPortfolioService')
    private readonly portfolio: CustomerPortfolioService
  ) {}

  /**
   * Revendedora só muda o pedido que é dela: de outra revendedora, da
   * administração ou inexistente, a resposta é o MESMO 404 (não revela
   * existência). A administração muda qualquer um. CONTACTED coloca a cliente
   * na carteira da revendedora dona. CONFIRMED não passa por aqui: só a
   * confirmação (`ConfirmOrderUseCase`) cria a venda e confirma o pedido.
   */
  async execute(
    user: UserPayload,
    id: string,
    to: OrderStatus
  ): Promise<OrderStatusResponseDto> {
    if (!(SETTABLE_ORDER_STATUSES as readonly OrderStatus[]).includes(to)) {
      throw new BadRequestException(`Status não aceito aqui: ${to}`)
    }
    const order = await this.orders.findById(id)
    if (!order) throw this.notFound()
    if (user.role === Role.RESELLER && order.resellerId !== user.id) {
      throw this.notFound()
    }
    if (!canTransition(order.status, to)) {
      throw new ConflictException(
        `Transição de status inválida: ${order.status} → ${to}`
      )
    }

    // Antes de gravar: a entrada na carteira é idempotente, então uma nova
    // tentativa depois de falha parcial não perde a cliente.
    if (isHandledStatus(to) && order.resellerId) {
      await this.portfolio.addCustomerOnOrderHandled(
        order.resellerId as UUID,
        order.customerId
      )
    }

    const updated = await this.orders.transition(
      order.id,
      order.status,
      to,
      new Date()
    )
    // Outra requisição mudou o status no meio do caminho
    if (!updated) throw new ConflictException('O order mudou de status')
    return { id: updated.id, status: updated.status }
  }

  private notFound() {
    return new NotFoundException('Order not found')
  }
}
