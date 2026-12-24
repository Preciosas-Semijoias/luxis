import {
  Body,
  Controller,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards
} from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import {
  CreateOrderDto,
  PublicOrderDto
} from '@/modules/order/application/dtos/order.dto'
import { CreateOrderUseCase } from '@/modules/order/application/use-cases/create-order.use-case'
import { MarkOrderWaOpenedUseCase } from '@/modules/order/application/use-cases/mark-order-wa-opened.use-case'
import { CookieOriginGuard } from '@/shared/infra/auth/customer/cookie-origin.guard'
import {
  CustomerDailyLimit,
  CustomerDailyLimitGuard
} from '@/shared/infra/auth/customer/customer-daily-limit.guard'
import { CurrentCustomer } from '@/shared/infra/auth/customer/current-customer.decorator'
import { CustomerAuthGuard } from '@/shared/infra/auth/customer/customer-auth.guard'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'

/**
 * Pedidos do site (cliente logada pelo Cognito). Sem prefixo global: o caminho
 * completo vive aqui. Guard de cliente (cookie ou Bearer) + conferência de
 * `Origin` nos POST/PATCH por cookie (CSRF). A resposta traz só código, link
 * do WhatsApp e quem atende: nada de nome, número cru, distância ou id.
 */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 20, ttl: 60000 } })
@UseGuards(CustomerAuthGuard, CookieOriginGuard)
@Controller('public/v1/orders')
export class PublicOrderController {
  constructor(
    private readonly createOrderUseCase: CreateOrderUseCase,
    private readonly markWaOpenedUseCase: MarkOrderWaOpenedUseCase
  ) {}

  @ApiOperation({
    summary:
      'Request contact about a catalog item (creates the order and routes it)',
    description:
      'Carrinho com 1 a 20 itens e cupom opcional; o preço e o desconto são sempre os do servidor (as mesmas regras da cotação do carrinho). Idempotente por cliente + carrinho em 10 minutos; carrinho alterado expira o pedido anterior ainda sem WhatsApp aberto. Exige perfil completo (409 PROFILE_INCOMPLETE). Com `catalogCode`, o pedido vai para a dona do link e a idempotência vale só dentro dele.',
    operationId: 'createPublicOrder'
  })
  @ApiResponse({ status: 201, type: PublicOrderDto })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Origin not allowed' })
  @ApiResponse({
    status: 404,
    description: 'Item not published or unavailable'
  })
  @ApiResponse({ status: 400, description: 'Invalid cart' })
  @ApiResponse({
    status: 409,
    description:
      'PROFILE_INCOMPLETE, CATALOG_UNAVAILABLE, ITEMS_UNAVAILABLE (unavailableSlugs) ou COUPON_NOT_APPLIED (hint com kind, code e message em pt-BR)'
  })
  @ApiResponse({ status: 429, description: 'Too many requests (daily limit)' })
  @UseGuards(CustomerDailyLimitGuard)
  @CustomerDailyLimit('orders')
  @HttpCode(201)
  @Post()
  async create(
    @Body() dto: CreateOrderDto,
    @CurrentCustomer() customer: CustomerPrincipal
  ): Promise<PublicOrderDto> {
    return this.createOrderUseCase.execute(
      customer,
      dto.items,
      dto.coupon,
      dto.catalogCode
    )
  }

  @ApiOperation({
    summary: 'Mark that the customer opened WhatsApp for this order',
    operationId: 'markPublicOrderWaOpened'
  })
  @ApiResponse({ status: 204, description: 'Marked (first time only)' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 404, description: 'Pedido not found' })
  @HttpCode(204)
  @Patch(':code/wa-opened')
  async waOpened(
    @Param('code') code: string,
    @CurrentCustomer() customer: CustomerPrincipal
  ): Promise<void> {
    await this.markWaOpenedUseCase.execute(customer, code)
  }
}
