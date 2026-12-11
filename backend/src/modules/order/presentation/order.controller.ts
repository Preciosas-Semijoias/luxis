import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger'
import {
  AdminOrderPageDto,
  AdminOrderPageQueryDto,
  ConfirmOrderDto,
  ConfirmOrderResponseDto,
  OrderConfirmationPreviewDto,
  OrderDetailDto,
  OrderStatusResponseDto,
  SetOrderItemAvailabilityDto,
  ResellerOrderPageDto,
  ResellerOrderPageQueryDto,
  UpdateOrderStatusDto
} from '@/modules/order/application/dtos/order.dto'
import { ConfirmOrderUseCase } from '@/modules/order/application/use-cases/confirm-order.use-case'
import { PreviewOrderConfirmationUseCase } from '@/modules/order/application/use-cases/preview-order-confirmation.use-case'
import { GetOrderPageUseCase } from '@/modules/order/application/use-cases/get-order-page.use-case'
import { GetMyOrdersUseCase } from '@/modules/order/application/use-cases/get-my-orders.use-case'
import { GetOrderUseCase } from '@/modules/order/application/use-cases/get-order.use-case'
import { SetOrderItemAvailabilityUseCase } from '@/modules/order/application/use-cases/set-order-item-availability.use-case'
import { UpdateOrderStatusUseCase } from '@/modules/order/application/use-cases/update-order-status.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ManageOrderPolicy } from '@/shared/infra/auth/policies/order/manage-order.policy'
import { ReadOrderPolicy } from '@/shared/infra/auth/policies/order/read-order.policy'
import { UpdateOrderPolicy } from '@/shared/infra/auth/policies/order/update-order.policy'

/** Rotas internas de pedidos (JWT interno: revendedora e administração). */
@ApiTags('Orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('orders')
export class OrderController {
  constructor(
    private readonly getMyOrdersUseCase: GetMyOrdersUseCase,
    private readonly getOrderPageUseCase: GetOrderPageUseCase,
    private readonly updateOrderStatusUseCase: UpdateOrderStatusUseCase,
    private readonly getOrderUseCase: GetOrderUseCase,
    private readonly setItemAvailabilityUseCase: SetOrderItemAvailabilityUseCase,
    private readonly previewConfirmationUseCase: PreviewOrderConfirmationUseCase,
    private readonly confirmOrderUseCase: ConfirmOrderUseCase
  ) {}

  @ApiOperation({
    summary:
      'My orders (reseller): newest first, optional status filter, with the customer contact',
    operationId: 'getMyOrders'
  })
  @ApiResponse({ status: 200, type: ResellerOrderPageDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadOrderPolicy())
  @HttpCode(200)
  @Get('my')
  async my(
    @CurrentUser() user: UserPayload,
    @Query() query: ResellerOrderPageQueryDto
  ): Promise<ResellerOrderPageDto> {
    return this.getMyOrdersUseCase.execute(user, query)
  }

  @ApiOperation({
    summary:
      'All orders (admin), filter by status, reseller, period and text search',
    operationId: 'getOrdersPage'
  })
  @ApiResponse({ status: 200, type: AdminOrderPageDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ManageOrderPolicy())
  @HttpCode(200)
  @Get('page')
  async page(
    @Query() query: AdminOrderPageQueryDto
  ): Promise<AdminOrderPageDto> {
    return this.getOrderPageUseCase.execute(query)
  }

  @ApiOperation({
    summary: 'Change an order status (owner reseller or admin)',
    description:
      'NEW → CONTACTED, ou CONTACTED → LOST (CONFIRMED não é aceito: use POST /orders/:id/confirm). Pedido de outra revendedora responde 404, igual a inexistente. CONTACTED coloca a cliente na carteira da revendedora.',
    operationId: 'updateOrderStatus'
  })
  @ApiResponse({ status: 200, type: OrderStatusResponseDto })
  @ApiResponse({ status: 400, description: 'Status not accepted (CONFIRMED)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Pedido not found' })
  @ApiResponse({ status: 409, description: 'Invalid status transition' })
  @CheckPolicies(new UpdateOrderPolicy())
  @HttpCode(200)
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: UserPayload
  ): Promise<OrderStatusResponseDto> {
    return this.updateOrderStatusUseCase.execute(user, id, dto.status)
  }

  @ApiOperation({
    summary: 'Order detail (owner reseller or admin)',
    description:
      'Itens com preço e conferência. Pedido de outra revendedora responde 404, igual a inexistente. `nearby` só vem nos itens MISSING (outras revendedoras do raio da cliente, com nome e peças).',
    operationId: 'getOrder'
  })
  @ApiResponse({ status: 200, type: OrderDetailDto })
  @ApiResponse({ status: 400, description: 'Invalid id' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Pedido not found' })
  @CheckPolicies(new ReadOrderPolicy())
  @HttpCode(200)
  @Get(':id')
  async detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: UserPayload
  ): Promise<OrderDetailDto> {
    return this.getOrderUseCase.execute(user, id)
  }

  @ApiOperation({
    summary: 'Mark whether the reseller has an order item (owner or admin)',
    description:
      'Muda só `availability` do item (UNKNOWN, HAVE ou MISSING) e devolve o detalhe atualizado. Pedido de outra revendedora ou item que não é do pedido respondem 404.',
    operationId: 'setOrderItemAvailability'
  })
  @ApiResponse({ status: 200, type: OrderDetailDto })
  @ApiResponse({ status: 400, description: 'Invalid availability or id' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Pedido or item not found' })
  @CheckPolicies(new UpdateOrderPolicy())
  @HttpCode(200)
  @Patch(':id/items/:itemId/availability')
  async setItemAvailability(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: SetOrderItemAvailabilityDto,
    @CurrentUser() user: UserPayload
  ): Promise<OrderDetailDto> {
    return this.setItemAvailabilityUseCase.execute(
      user,
      id,
      itemId,
      dto.availability
    )
  }

  @ApiOperation({
    summary: 'Preview the order confirmation (owner reseller or admin)',
    description:
      'Compara, por item, o preço do pedido com o preço atual do modelo. Pedido migrado nunca marca mudança. Pedido de outra revendedora responde 404, igual a inexistente.',
    operationId: 'previewOrderConfirmation'
  })
  @ApiResponse({ status: 200, type: OrderConfirmationPreviewDto })
  @ApiResponse({ status: 400, description: 'Invalid id' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Pedido not found' })
  @CheckPolicies(new ReadOrderPolicy())
  @HttpCode(200)
  @Get(':id/confirmation-preview')
  async confirmationPreview(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: UserPayload
  ): Promise<OrderConfirmationPreviewDto> {
    return this.previewConfirmationUseCase.execute(user, id)
  }

  @ApiOperation({
    summary: 'Confirm an order and create the sale (owner reseller or admin)',
    description:
      'Escolhe as peças físicas por item (do modelo do item), registra o que ficou de fora e cria a venda (revendedora: inventário dela; administração: estoque central, venda PENDING). KEEP_ORDER só para a administração e com motivo. Pedido já CONFIRMED, LOST ou EXPIRED responde 409; duas confirmações simultâneas criam uma venda só.',
    operationId: 'confirmOrder'
  })
  @ApiResponse({ status: 200, type: ConfirmOrderResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Invalid pieces, retirements or reason'
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Pedido not found' })
  @ApiResponse({
    status: 409,
    description: 'Order not confirmable or piece unavailable'
  })
  @CheckPolicies(new UpdateOrderPolicy())
  @HttpCode(200)
  @Post(':id/confirm')
  async confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmOrderDto,
    @CurrentUser() user: UserPayload
  ): Promise<ConfirmOrderResponseDto> {
    return this.confirmOrderUseCase.execute(user, id, dto)
  }
}
