import { Controller, Get, HttpCode, Query } from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import {
  OrderKpiSummaryDto,
  OrdersByResellerDto
} from '@/modules/kpi/admin/application/dtos/order/order-kpi.dto'
import { GetOrderKpiSummaryUseCase } from '@/modules/kpi/admin/application/use-cases/order/get-order-kpi-summary-kpi.use-case'
import { GetOrdersByResellerUseCase } from '@/modules/kpi/admin/application/use-cases/order/get-orders-by-reseller-kpi.use-case'
import { ParamsDto } from '@/shared/common/dtos/params.dto'
import { AdminKpiEndpoint } from '@/shared/infra/auth/decorators/admin-kpi-endpoint.decorator'
import { CustomLogger } from '@/shared/infra/logging/logger.service'

@ApiTags('Admins KPIs - Orders')
@AdminKpiEndpoint()
@Controller('kpi/admin/orders')
export class AdminOrderKpiController {
  constructor(
    private readonly logger: CustomLogger,
    private readonly getOrderKpiSummaryUseCase: GetOrderKpiSummaryUseCase,
    private readonly getOrdersByResellerUseCase: GetOrdersByResellerUseCase
  ) {}

  @ApiOperation({
    summary: 'Get Pedido KPI Summary',
    description:
      'Conversão (CONFIRMED / recebidos), tempo médio até o primeiro contato e % que caiu na administração. Período opcional (start/end) sobre a data de criação do pedido.',
    operationId: 'getOrderKpiSummary'
  })
  @ApiResponse({
    status: 200,
    description: 'Pedido KPI summary returned successfully',
    type: OrderKpiSummaryDto
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @HttpCode(200)
  @Get('summary')
  async getSummary(@Query() qParams: ParamsDto) {
    this.logger.log('Get Order KPI Summary', 'AdminKpiController')
    return this.getOrderKpiSummaryUseCase.execute(qParams)
  }

  @ApiOperation({
    summary: 'Get Pedidos By Reseller',
    operationId: 'getOrdersByReseller'
  })
  @ApiResponse({
    status: 200,
    description: 'Pedidos by reseller returned successfully',
    type: [OrdersByResellerDto]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @HttpCode(200)
  @Get('by-reseller')
  async getByReseller(@Query() qParams: ParamsDto) {
    this.logger.log('Get Orders By Reseller', 'AdminKpiController')
    return this.getOrdersByResellerUseCase.execute(qParams)
  }
}
