import { Inject, Injectable } from '@nestjs/common'
import {
  ResellerOrderPageQueryDto,
  ResellerOrderPageDto
} from '@/modules/order/application/dtos/order.dto'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

@Injectable()
export class GetMyOrdersUseCase {
  constructor(
    @Inject(ORDER_REPOSITORY)
    private readonly orders: OrderRepository
  ) {}

  /**
   * Só os pedidos da própria revendedora, mais novos primeiro. O nome e o
   * telefone da cliente saem aqui porque o pedido existir para ela é a razão
   * do contato; CPF, e-mail, CEP e coordenadas nunca entram na consulta.
   */
  async execute(
    user: UserPayload,
    query: ResellerOrderPageQueryDto
  ): Promise<ResellerOrderPageDto> {
    const page = query.page ?? 1
    const limit = query.limit ?? 20
    const { items, total } = await this.orders.pageForReseller(
      user.id,
      page,
      limit,
      query.status
    )
    return {
      items: items.map((r) => ({
        id: r.id,
        code: r.code,
        productName: r.productName,
        itemCount: r.itemCount,
        itemsSummary: r.itemsSummary,
        total: r.total,
        status: r.status,
        createdAt: r.createdAt,
        customer: { name: r.customerName, phone: r.customerPhone }
      })),
      total,
      page,
      limit
    }
  }
}
