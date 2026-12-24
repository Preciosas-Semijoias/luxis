import { DeleteProductUseCase } from '@/modules/product/application/use-cases/delete-product.use-case'
import { GetProductsPageUseCase } from '@/modules/product/application/use-cases/get-products-page.use-case'
import { ProductPageQueryDto } from '@/modules/product/application/dtos/product-page-query.dto'
import { ProductPageResponseDto } from '@/modules/product/application/dtos/product-page-response.dto'
import { GetOneProductUseCase } from '@/modules/product/application/use-cases/get-one-product.use-case'
import { UpdateProductUseCase } from '@/modules/product/application/use-cases/update-product.use-case'
import { GetAvailableProductsUseCase } from '@/modules/product/application/use-cases/get-available-products.use-case'
import { UpdateProductDto } from '@/modules/product/application/dtos/update-product.dto'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { DeleteProductPolicy } from '@/shared/infra/auth/policies/product/delete-product.policy'
import { ReadProductPolicy } from '@/shared/infra/auth/policies/product/read-product.policy'
import { UpdateProductPolicy } from '@/shared/infra/auth/policies/product/update-product.policy'
import { GetProductHoldersUseCase } from '@/modules/product/application/use-cases/get-product-holders.use-case'
import {
  ProductHolderDto,
  ProductHoldersQueryDto
} from '@/modules/product/application/dtos/product-holders.dto'
import { GetProductsSummaryUseCase } from '@/modules/product/application/use-cases/get-products-summary.use-case'
import {
  ProductCategorySummaryRowDto,
  ProductSummaryRowDto
} from '@/modules/product/application/dtos/product-summary.dto'
import {
  ForbiddenException,
  Controller,
  Body,
  Patch,
  Param,
  Get,
  Delete,
  UseGuards,
  HttpCode,
  Query,
  ParseUUIDPipe
} from '@nestjs/common'
import { UUID } from 'crypto'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import {
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiTags,
  ApiBearerAuth
} from '@nestjs/swagger'
import { ProductResponseDto } from '@/modules/product/application/dtos/product-response.dto'
import { ProductResponseMapper } from '@/modules/product/application/mappers/product-response.mapper'

import { ProductMeasuredWeightReader } from '@/modules/product/application/services/product-measured-weight.reader'
import { Role } from '@/modules/user/domain/enums/user-role.enum'

/** Só a administração vê o peso próprio da peça (conferência de lote). */
const isStaff = (user: UserPayload): boolean =>
  user.role === Role.ADMIN || user.role === Role.ASSISTANT

@ApiTags('Products')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('products')
export class ProductController {
  constructor(
    private readonly updateProductUseCase: UpdateProductUseCase,
    private readonly getProductsPageUseCase: GetProductsPageUseCase,
    private readonly getProductsSummaryUseCase: GetProductsSummaryUseCase,
    private readonly getProductHoldersUseCase: GetProductHoldersUseCase,
    private readonly getOneProductUseCase: GetOneProductUseCase,
    private readonly deleteProductUseCase: DeleteProductUseCase,
    private readonly getAvailableProductsUseCase: GetAvailableProductsUseCase,
    private readonly measuredWeights: ProductMeasuredWeightReader,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary:
      'Get a page of products (search, filters and sorting in the database)',
    operationId: 'getProductsPage'
  })
  @ApiResponse({
    status: 200,
    description: 'Page of products returned successfully',
    type: ProductPageResponseDto
  })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadProductPolicy())
  @HttpCode(200)
  @Get('page')
  async getPage(
    @CurrentUser() user: UserPayload,
    @Query() query: ProductPageQueryDto
  ): Promise<ProductPageResponseDto> {
    this.logger.log(
      `Getting products page - Requested by user ${user.id}`,
      'ProductController'
    )
    const page = await this.getProductsPageUseCase.execute(query, user)
    const weights = isStaff(user)
      ? await this.measuredWeights.byIds(page.items.map((p) => p.id))
      : undefined
    return {
      items: ProductResponseMapper.toDtoList(page.items, weights),
      total: page.total,
      page: query.page ?? 1,
      limit: query.limit ?? 50,
      statusCounts: page.statusCounts,
      totals: page.totals
    }
  }

  @ApiOperation({
    summary:
      'Count and sums of products per model and status (database aggregate)',
    operationId: 'getProductsSummary'
  })
  @ApiResponse({ status: 200, type: [ProductSummaryRowDto] })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadProductPolicy())
  @HttpCode(200)
  @Get('summary')
  async getSummary(@CurrentUser() user: UserPayload) {
    return this.getProductsSummaryUseCase.execute(user)
  }

  @ApiOperation({
    summary:
      'Count and sums of products per category and status (database aggregate)',
    operationId: 'getProductsSummaryByCategory'
  })
  @ApiResponse({ status: 200, type: [ProductCategorySummaryRowDto] })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadProductPolicy())
  @HttpCode(200)
  @Get('summary/by-category')
  async getSummaryByCategory(@CurrentUser() user: UserPayload) {
    return this.getProductsSummaryUseCase.executeByCategory(user)
  }

  @ApiOperation({
    summary: 'Who holds each of the given products (admin and assistant)',
    operationId: 'getProductHolders'
  })
  @ApiResponse({ status: 200, type: [ProductHolderDto] })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadProductPolicy())
  @HttpCode(200)
  @Get('holders')
  async getHolders(
    @CurrentUser() user: UserPayload,
    @Query() query: ProductHoldersQueryDto
  ) {
    return this.getProductHoldersUseCase.execute(query.ids, user)
  }

  @ApiOperation({
    summary: 'Get available products (IN_STOCK)',
    operationId: 'getAvailableProducts'
  })
  @ApiResponse({
    status: 200,
    description: 'List of available products returned successfully',
    type: [ProductResponseDto]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadProductPolicy())
  @HttpCode(200)
  @Get('available/in-stock')
  async getAvailable(@CurrentUser() user: UserPayload) {
    if (!isStaff(user)) {
      throw new ForbiddenException('O estoque central é só para a equipe.')
    }
    this.logger.log(
      `Getting available products - Requested by user ${user.id}`,
      'ProductController'
    )
    const products = await this.getAvailableProductsUseCase.execute()
    const weights = await this.measuredWeights.byIds(products.map((p) => p.id))
    return ProductResponseMapper.toDtoList(products, weights)
  }

  @ApiOperation({
    summary: 'Get a specific product',
    operationId: 'getOneProduct'
  })
  @ApiParam({ name: 'id', description: 'Product ID' })
  @ApiResponse({
    status: 200,
    description: 'Product found successfully',
    type: ProductResponseDto
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  @CheckPolicies(new ReadProductPolicy())
  @HttpCode(200)
  @Get(':id')
  async getOne(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.log(
      `Getting product ${id} - Requested by user ${user.id}`,
      'ProductController'
    )
    const product = await this.getOneProductUseCase.execute(id, user)
    const weights = isStaff(user)
      ? await this.measuredWeights.byIds([product.id])
      : undefined
    return ProductResponseMapper.toDto(
      product,
      weights ? (weights.get(product.id) ?? null) : undefined
    )
  }

  @ApiOperation({ summary: 'Update a product', operationId: 'updateProduct' })
  @ApiParam({ name: 'id', description: 'Product ID' })
  @ApiBody({ type: UpdateProductDto })
  @ApiResponse({
    status: 200,
    description: 'Product updated successfully',
    type: ProductResponseDto
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new UpdateProductPolicy())
  @HttpCode(200)
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Updating product ${id} - Requested by user ${user.id}`,
      'ProductController'
    )
    const product = await this.updateProductUseCase.execute(id, dto)
    const weights = isStaff(user)
      ? await this.measuredWeights.byIds([product.id])
      : undefined
    return ProductResponseMapper.toDto(
      product,
      weights ? (weights.get(product.id) ?? null) : undefined
    )
  }

  @ApiOperation({ summary: 'Delete a product', operationId: 'deleteProduct' })
  @ApiParam({ name: 'id', description: 'Product ID' })
  @ApiResponse({ status: 204, description: 'Product deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new DeleteProductPolicy())
  @HttpCode(204)
  @Delete(':id')
  async delete(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Deleting product ${id} - Requested by user ${user.id}`,
      'ProductController'
    )
    return await this.deleteProductUseCase.execute(id)
  }
}
