import {
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  Query
} from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { CatalogQueryDto } from '@/modules/catalog/application/dtos/catalog-query.dto'
import {
  PublicCatalogCategoryDto,
  PublicCatalogItemDto,
  PublicCatalogPageDto
} from '@/modules/catalog/application/dtos/public-catalog.dto'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { ListPublicCategoriesUseCase } from '@/modules/catalog/application/use-cases/list-public-categories.use-case'
import { PublicResellerCatalogDto } from '@/modules/reseller-catalog/application/dtos/reseller-catalog.dto'
import { CATALOG_CODE_PATTERN } from '@/modules/reseller-catalog/domain/catalog-code'
import {
  type CatalogOwner,
  RESELLER_CATALOG_REPOSITORY,
  type ResellerCatalogRepository
} from '@/modules/reseller-catalog/domain/reseller-catalog.repository'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'

/** Sem cache: desativar o link ou vender a peça vale na requisição seguinte. */
const NO_STORE = 'private, no-store'

/**
 * Catálogo público do link `/r/<código>`: o mesmo do geral, restrito às peças
 * que estão com a dona do código. Da dona só sai o primeiro nome.
 */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 120, ttl: 60000 } })
@Controller('public/v1/reseller-catalogs/:code')
export class PublicResellerCatalogController {
  constructor(
    @Inject(RESELLER_CATALOG_REPOSITORY)
    private readonly catalogs: ResellerCatalogRepository,
    private readonly listCatalog: ListCatalogUseCase,
    private readonly getCatalogItem: GetCatalogItemUseCase,
    private readonly listCategories: ListPublicCategoriesUseCase
  ) {}

  /** 404 igual para código malformado, inexistente ou de dona inelegível. */
  private async owner(code: string): Promise<CatalogOwner> {
    const owner = CATALOG_CODE_PATTERN.test(code)
      ? await this.catalogs.findActiveOwner(code)
      : null
    if (!owner) throw new NotFoundException('Catalog not found')
    return owner
  }

  @ApiOperation({
    summary: 'Get a reseller catalog link',
    operationId: 'getPublicResellerCatalog'
  })
  @ApiResponse({ status: 200, type: PublicResellerCatalogDto })
  @ApiResponse({ status: 404, description: 'Unknown or disabled link' })
  @Header('Cache-Control', NO_STORE)
  @Get()
  async get(@Param('code') code: string): Promise<PublicResellerCatalogDto> {
    const { firstName } = await this.owner(code)
    return { resellerName: firstName }
  }

  @ApiOperation({
    summary: "List the reseller's available items (paginated)",
    operationId: 'listPublicResellerCatalogItems'
  })
  @ApiResponse({ status: 200, type: PublicCatalogPageDto })
  @ApiResponse({ status: 404, description: 'Unknown or disabled link' })
  @Header('Cache-Control', NO_STORE)
  @Get('items')
  async list(
    @Param('code') code: string,
    @Query() query: CatalogQueryDto
  ): Promise<PublicCatalogPageDto> {
    const { resellerId } = await this.owner(code)
    return this.listCatalog.execute(query, resellerId)
  }

  @ApiOperation({
    summary: "Get one of the reseller's available items by slug",
    operationId: 'getPublicResellerCatalogItem'
  })
  @ApiResponse({ status: 200, type: PublicCatalogItemDto })
  @ApiResponse({ status: 404, description: 'Unknown link or item unavailable' })
  @Header('Cache-Control', NO_STORE)
  @Get('items/:slug')
  async getBySlug(
    @Param('code') code: string,
    @Param('slug') slug: string
  ): Promise<PublicCatalogItemDto> {
    const { resellerId } = await this.owner(code)
    return this.getCatalogItem.execute(slug, resellerId)
  }

  @ApiOperation({
    summary: "List categories of the reseller's available items",
    operationId: 'listPublicResellerCatalogCategories'
  })
  @ApiResponse({ status: 200, type: [PublicCatalogCategoryDto] })
  @ApiResponse({ status: 404, description: 'Unknown or disabled link' })
  @Header('Cache-Control', NO_STORE)
  @Get('categories')
  async categories(
    @Param('code') code: string
  ): Promise<PublicCatalogCategoryDto[]> {
    const { resellerId } = await this.owner(code)
    return this.listCategories.execute(resellerId)
  }
}
