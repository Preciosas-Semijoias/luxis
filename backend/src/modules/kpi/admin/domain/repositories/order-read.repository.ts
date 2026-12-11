import {
  OrderKpiSummaryDto,
  OrdersByResellerDto
} from '@/modules/kpi/admin/application/dtos/order/order-kpi.dto'
import { ParamsDto } from '@/shared/common/dtos/params.dto'

export abstract class OrderReadRepository {
  /** Totais do período: conversão, tempo até o contato e % na administração. */
  abstract summary(qParams: ParamsDto): Promise<OrderKpiSummaryDto>
  /** Pedidos recebidos, vendidos e tempo até o contato por revendedora. */
  abstract byReseller(qParams: ParamsDto): Promise<OrdersByResellerDto[]>
}
