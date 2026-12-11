import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
  UseInterceptors
} from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import {
  FavoriteSlugsDto,
  MergeFavoritesDto
} from '@/modules/favorite/application/dtos/favorite.dto'
import { AddMyFavoriteUseCase } from '@/modules/favorite/application/use-cases/add-my-favorite.use-case'
import { ListMyFavoritesUseCase } from '@/modules/favorite/application/use-cases/list-my-favorites.use-case'
import { MergeFavoritesUseCase } from '@/modules/favorite/application/use-cases/merge-favorites.use-case'
import { RemoveMyFavoriteUseCase } from '@/modules/favorite/application/use-cases/remove-my-favorite.use-case'
import { NoStoreInterceptor } from '@/modules/customer-auth/presentation/customer-auth.controller'
import { CookieOriginGuard } from '@/shared/infra/auth/customer/cookie-origin.guard'
import { CurrentCustomer } from '@/shared/infra/auth/customer/current-customer.decorator'
import { CustomerAuthGuard } from '@/shared/infra/auth/customer/customer-auth.guard'
import { CustomerPrincipal } from '@/shared/infra/auth/customer/customer-principal'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'
import { SlugParamPipe } from '@/modules/favorite/presentation/slug-param.pipe'

/**
 * Favoritos da cliente logada (sessão do Cognito, como o perfil). Nada de id
 * na URL: a conta é a do token (sem IDOR). PUT/DELETE/POST por cookie conferem
 * o `Origin`. Respostas nunca ficam em cache.
 */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@UseGuards(CustomerAuthGuard, CookieOriginGuard)
@UseInterceptors(NoStoreInterceptor)
@Controller('public/v1/me/favorites')
export class MeFavoritesController {
  constructor(
    private readonly listUseCase: ListMyFavoritesUseCase,
    private readonly addUseCase: AddMyFavoriteUseCase,
    private readonly removeUseCase: RemoveMyFavoriteUseCase,
    private readonly mergeUseCase: MergeFavoritesUseCase
  ) {}

  @ApiOperation({
    summary: 'Favoritos da conta logada (slugs, mais recentes primeiro)',
    operationId: 'listMyFavorites'
  })
  @ApiResponse({ status: 200, type: FavoriteSlugsDto })
  @ApiResponse({ status: 401, description: 'Sem sessão.' })
  @HttpCode(200)
  @Get()
  list(@CurrentCustomer() customer: CustomerPrincipal) {
    return this.listUseCase.execute(customer)
  }

  // `merge` antes de `:slug` (rota literal primeiro).
  @ApiOperation({
    summary:
      'Junta a lista local ao perfil (até 100) e limpa o contador anônimo do aparelho',
    operationId: 'mergeMyFavorites'
  })
  @ApiResponse({ status: 200, type: FavoriteSlugsDto })
  @ApiResponse({ status: 401, description: 'Sem sessão.' })
  @ApiResponse({ status: 409, description: 'PROFILE_REQUIRED (sem perfil).' })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post('merge')
  merge(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Body() dto: MergeFavoritesDto
  ) {
    return this.mergeUseCase.execute(customer, dto)
  }

  @ApiOperation({
    summary: 'Favorita uma peça (idempotente)',
    operationId: 'addMyFavorite'
  })
  @ApiResponse({ status: 204, description: 'Salvo (ou já estava).' })
  @ApiResponse({ status: 401, description: 'Sem sessão.' })
  @ApiResponse({ status: 404, description: 'Peça desconhecida.' })
  @ApiResponse({
    status: 409,
    description: 'FAVORITES_LIMIT (101º) ou PROFILE_REQUIRED (sem perfil).'
  })
  @HttpCode(204)
  @Put(':slug')
  async add(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Param('slug', SlugParamPipe) slug: string
  ): Promise<void> {
    await this.addUseCase.execute(customer, slug)
  }

  @ApiOperation({
    summary: 'Desfavorita uma peça (idempotente)',
    operationId: 'removeMyFavorite'
  })
  @ApiResponse({ status: 204, description: 'Removido (ou não estava).' })
  @ApiResponse({ status: 401, description: 'Sem sessão.' })
  @HttpCode(204)
  @Delete(':slug')
  async remove(
    @CurrentCustomer() customer: CustomerPrincipal,
    @Param('slug', SlugParamPipe) slug: string
  ): Promise<void> {
    await this.removeUseCase.execute(customer, slug)
  }
}
