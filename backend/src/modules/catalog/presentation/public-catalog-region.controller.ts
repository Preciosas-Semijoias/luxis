import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  UseGuards
} from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { PublicRegionStockDto } from '@/modules/catalog/application/dtos/public-catalog.dto'
import { GetRegionStockUseCase } from '@/modules/catalog/application/use-cases/get-region-stock.use-case'
import { CurrentCustomer } from '@/shared/infra/auth/customer/current-customer.decorator'
import { CustomerAuthGuard } from '@/shared/infra/auth/customer/customer-auth.guard'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'

/**
 * Estoque na região da cliente logada. Controller à parte do catálogo de
 * propósito: aquele usa CacheInterceptor + Cache-Control público, e esta
 * resposta é por cliente (nunca pode ir para cache compartilhado).
 */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 60, ttl: 60000 } })
@UseGuards(CustomerAuthGuard)
@Controller('public/v1/catalog')
export class PublicCatalogRegionController {
  constructor(private readonly regionStockUseCase: GetRegionStockUseCase) {}

  @ApiOperation({
    summary: 'Units of a catalog item held by resellers near the customer',
    description:
      'Cliente logada. Soma das peças disponíveis do modelo em revendedoras dentro do raio das Configurações a partir das coordenadas da cliente. Sem coordenadas, units = 0. Nunca devolve nomes de revendedoras.',
    operationId: 'getPublicCatalogRegionStock'
  })
  @ApiResponse({ status: 200, type: PublicRegionStockDto })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 404, description: 'Not published or unavailable' })
  @Header('Cache-Control', 'private, no-store')
  @HttpCode(200)
  @Get(':slug/region-stock')
  async regionStock(
    @Param('slug') slug: string,
    @CurrentCustomer() customer: CustomerPrincipal
  ): Promise<PublicRegionStockDto> {
    return this.regionStockUseCase.execute(customer, slug)
  }
}
