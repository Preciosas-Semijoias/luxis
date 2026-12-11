import { Inject, Injectable } from '@nestjs/common'
import { UUID } from 'crypto'
import {
  AdminOrderPageDto,
  AdminOrderPageQueryDto
} from '@/modules/order/application/dtos/order.dto'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'

@Injectable()
export class GetOrderPageUseCase {
  constructor(
    @Inject(ORDER_REPOSITORY)
    private readonly orders: OrderRepository
  ) {}

  /** Visão da administração: todos os pedidos, com filtros; CPF só mascarado. */
  async execute(query: AdminOrderPageQueryDto): Promise<AdminOrderPageDto> {
    const page = query.page ?? 1
    const limit = query.limit ?? 20
    const { items, total } = await this.orders.pageForAdmin({
      status: query.status,
      resellerId: query.resellerId as UUID | undefined,
      start: query.start,
      end: query.end,
      search: query.search,
      sort: query.sort,
      page,
      limit
    })
    return {
      items: items.map((r) => ({
        id: r.id,
        code: r.code,
        productName: r.productName,
        itemCount: r.itemCount,
        itemsSummary: r.itemsSummary,
        total: r.total,
        status: r.status,
        assignedTo: r.assignedTo,
        assignedBy: r.assignedBy,
        distanceKm: r.distanceKm,
        resellerId: r.resellerId,
        resellerName: r.resellerName,
        createdAt: r.createdAt,
        contactedAt: r.contactedAt,
        waOpenedAt: r.waOpenedAt,
        customer: {
          id: r.customerId,
          name: r.customerName,
          email: r.customerEmail,
          cpfMask: r.customerCpfMask
        }
      })),
      total,
      page,
      limit
    }
  }
}
