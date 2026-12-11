import { CacheInterceptor } from '@nestjs/cache-manager'
import {
  Controller,
  Get,
  Header,
  HttpCode,
  UseInterceptors
} from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { PublicCatalogCategoryDto } from '@/modules/catalog/application/dtos/public-catalog.dto'
import { ListPublicCategoriesUseCase } from '@/modules/catalog/application/use-cases/list-public-categories.use-case'
import { CATALOG_CACHE_CONTROL } from '@/modules/catalog/presentation/public-catalog.controller'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'

/** Categorias com ao menos um modelo visível no catálogo (máx. 100). */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 120, ttl: 60000 } })
@UseInterceptors(CacheInterceptor)
@Controller('public/v1/categories')
export class PublicCategoriesController {
  constructor(private readonly listUseCase: ListPublicCategoriesUseCase) {}

  @ApiOperation({
    summary: 'List categories that have visible catalog items',
    operationId: 'listPublicCategories'
  })
  @ApiResponse({ status: 200, type: [PublicCatalogCategoryDto] })
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  @HttpCode(200)
  @Get()
  async list(): Promise<PublicCatalogCategoryDto[]> {
    return this.listUseCase.execute()
  }
}
