import { CacheInterceptor } from '@nestjs/cache-manager'
import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Query,
  UseInterceptors
} from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import {
  BySlugsQueryDto,
  CatalogQueryDto,
  FeaturedQueryDto
} from '@/modules/catalog/application/dtos/catalog-query.dto'
import {
  PublicCatalogBySlugsDto,
  PublicCatalogItemDto,
  PublicCatalogPageDto
} from '@/modules/catalog/application/dtos/public-catalog.dto'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogBySlugsUseCase } from '@/modules/catalog/application/use-cases/list-catalog-by-slugs.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { ListFeaturedCatalogUseCase } from '@/modules/catalog/application/use-cases/list-featured-catalog.use-case'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'

/** Cache HTTP: CDN/navegador 60 s, e serve velho por até 5 min enquanto revalida. */
export const CATALOG_CACHE_CONTROL =
  'public, max-age=60, stale-while-revalidate=300'

/**
 * Catálogo público (sem autenticação). Sem prefixo global no app: o caminho
 * completo vive aqui. Cache em memória de 60 s (CacheInterceptor, TTL do
 * CacheModule do módulo) e throttling: padrão global (THROTTLE_LIMIT, 300
 * req/min por IP) com limite próprio de 120 req/min nestas rotas.
 */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 120, ttl: 60000 } })
@UseInterceptors(CacheInterceptor)
@Controller('public/v1/catalog')
export class PublicCatalogController {
  constructor(
    private readonly listCatalogUseCase: ListCatalogUseCase,
    private readonly listFeaturedUseCase: ListFeaturedCatalogUseCase,
    private readonly getCatalogItemUseCase: GetCatalogItemUseCase,
    private readonly listBySlugsUseCase: ListCatalogBySlugsUseCase
  ) {}

  @ApiOperation({
    summary: 'List published catalog items (paginated)',
    operationId: 'listPublicCatalog'
  })
  @ApiResponse({ status: 200, type: PublicCatalogPageDto })
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  @HttpCode(200)
  @Get()
  async list(@Query() query: CatalogQueryDto): Promise<PublicCatalogPageDto> {
    return this.listCatalogUseCase.execute(query)
  }

  @ApiOperation({
    summary: 'List featured catalog items',
    operationId: 'listPublicCatalogFeatured'
  })
  @ApiResponse({ status: 200, type: [PublicCatalogItemDto] })
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  @HttpCode(200)
  @Get('featured')
  async featured(
    @Query() query: FeaturedQueryDto
  ): Promise<PublicCatalogItemDto[]> {
    return this.listFeaturedUseCase.execute(query)
  }

  @ApiOperation({
    summary: 'List catalog items by slugs (favorites page)',
    operationId: 'listPublicCatalogBySlugs',
    description:
      'Até 100 slugs separados por vírgula. Mesma visibilidade, preços e promoções do catálogo; o que não estiver à venda vem em `missing`.'
  })
  @ApiResponse({ status: 200, type: PublicCatalogBySlugsDto })
  @ApiResponse({ status: 400, description: 'More than 100 slugs' })
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  @HttpCode(200)
  @Get('by-slugs')
  async bySlugs(
    @Query() query: BySlugsQueryDto
  ): Promise<PublicCatalogBySlugsDto> {
    const slugs = query.slugs
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    return this.listBySlugsUseCase.execute(slugs)
  }

  @ApiOperation({
    summary: 'Get a catalog item by slug',
    operationId: 'getPublicCatalogItem'
  })
  @ApiResponse({ status: 200, type: PublicCatalogItemDto })
  @ApiResponse({ status: 404, description: 'Not published or unavailable' })
  @Header('Cache-Control', CATALOG_CACHE_CONTROL)
  @HttpCode(200)
  @Get(':slug')
  async getBySlug(@Param('slug') slug: string): Promise<PublicCatalogItemDto> {
    return this.getCatalogItemUseCase.execute(slug)
  }
}
