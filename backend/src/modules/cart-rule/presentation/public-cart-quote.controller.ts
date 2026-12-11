import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  UseGuards
} from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import {
  CartQuoteDto,
  CartQuoteRequestDto
} from '@/modules/cart-rule/application/dtos/cart-quote.dto'
import { GetCartQuoteUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-quote.use-case'
import { CurrentCustomer } from '@/shared/infra/auth/customer/current-customer.decorator'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'
import { OptionalCustomerAuthGuard } from '@/shared/infra/auth/customer/optional-customer-auth.guard'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'

/**
 * Cotação pública do carrinho (regras e cupom). Anônima permitida; com cliente
 * logada (cookie ou Bearer) vale também primeira compra e regras exclusivas.
 * Só lê (nada é gravado), por isso não exige `Origin`. Resposta por cliente:
 * nunca vai para cache compartilhado. Mesmo limite de 20/min do checkout.
 */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 20, ttl: 60000 } })
@UseGuards(OptionalCustomerAuthGuard)
@Controller('public/v1/cart')
export class PublicCartQuoteController {
  constructor(private readonly getCartQuote: GetCartQuoteUseCase) {}

  @ApiOperation({
    summary: 'Quote a cart with automatic rules and an optional coupon',
    description:
      'Calcula o carrinho no servidor (preço por peça + regras + cupom) sem gravar nada. Slug inexistente ou indisponível vai para `unavailable`; cupom que não vale vira uma dica em `hints`.',
    operationId: 'quotePublicCart'
  })
  @ApiResponse({ status: 200, type: CartQuoteDto })
  @ApiResponse({ status: 400, description: 'Invalid cart' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(200)
  @Post('quote')
  async quote(
    @Body() dto: CartQuoteRequestDto,
    @CurrentCustomer() customer: CustomerPrincipal | undefined
  ): Promise<CartQuoteDto> {
    return this.getCartQuote.execute(customer, dto)
  }
}
