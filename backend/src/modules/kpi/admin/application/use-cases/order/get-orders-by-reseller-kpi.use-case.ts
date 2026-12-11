import { Inject, Injectable } from '@nestjs/common'
import { OrdersByResellerDto } from '@/modules/kpi/admin/application/dtos/order/order-kpi.dto'
import { OrderReadRepository } from '@/modules/kpi/admin/domain/repositories/order-read.repository'
import { ParamsDto } from '@/shared/common/dtos/params.dto'

@Injectable()
export class GetOrdersByResellerUseCase {
  constructor(
    @Inject('OrderReadRepository')
    private readonly orderReadRepo: OrderReadRepository
  ) {}

  async execute(qParams: ParamsDto): Promise<OrdersByResellerDto[]> {
    return this.orderReadRepo.byReseller(qParams)
  }
}
