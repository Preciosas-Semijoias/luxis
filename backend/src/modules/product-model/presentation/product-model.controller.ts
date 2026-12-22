import { CreateProductModelUseCase } from '@/modules/product-model/application/use-cases/create-product-model.use-case'
import { DeleteProductModelUseCase } from '@/modules/product-model/application/use-cases/delete-product-model.use-case'
import { GetOneProductModelUseCase } from '@/modules/product-model/application/use-cases/get-one-product-model.use-case'
import { UpdateProductModelUseCase } from '@/modules/product-model/application/use-cases/update-product-model.use-case'
import { CreateProductModelDto } from '@/modules/product-model/application/dtos/create-product-model.dto'
import { UpdateProductModelDto } from '@/modules/product-model/application/dtos/update-product-model.dto'
import { SetProductModelPublicationUseCase } from '@/modules/product-model/application/use-cases/set-product-model-publication.use-case'
import { SetProductModelFeaturedUseCase } from '@/modules/product-model/application/use-cases/set-product-model-featured.use-case'
import { SetProductModelSortOrderUseCase } from '@/modules/product-model/application/use-cases/set-product-model-sort-order.use-case'
import { ReplaceProductModelImagesUseCase } from '@/modules/product-model/application/use-cases/replace-product-model-images.use-case'
import { SetProductModelSlugUseCase } from '@/modules/product-model/application/use-cases/set-product-model-slug.use-case'
import { MediaService } from '@/shared/infra/media/media.service'
import {
  CreateImageUploadUrlDto,
  ImageUploadUrlResponseDto,
  ReplaceProductModelImagesDto,
  SetProductModelFeaturedDto,
  SetProductModelPublicationDto,
  SetProductModelSlugDto,
  SetProductModelSortOrderDto
} from '@/modules/product-model/application/dtos/catalog-publishing.dto'
import { ManageProductModelCatalogPolicy } from '@/shared/infra/auth/policies/product-model/manage-product-model-catalog.policy'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import {
  Controller,
  Post,
  Body,
  UseGuards,
  Patch,
  Put,
  Param,
  Delete,
  Get,
  HttpCode,
  Inject,
  Query,
  ParseUUIDPipe
} from '@nestjs/common'
import { UUID } from 'crypto'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { ReadProductModelPolicy } from '@/shared/infra/auth/policies/product-model/read-product-model.policy'
import { CreateProductModelPolicy } from '@/shared/infra/auth/policies/product-model/create-product-model.policy'
import { UpdateProductModelPolicy } from '@/shared/infra/auth/policies/product-model/update-product-model.policy'
import { DeleteProductModelPolicy } from '@/shared/infra/auth/policies/product-model/delete-product-model.policy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import {
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiTags,
  ApiBearerAuth
} from '@nestjs/swagger'
import { ProductModelListItemDto } from '@/modules/product-model/application/dtos/product-model-list-item.dto'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { GetModelPricesUseCase } from '@/modules/product-model/application/use-cases/get-model-prices.use-case'
import { ModelPricesDto } from '@/modules/product-model/application/dtos/model-prices.dto'
import { ReadProductModelPricesPolicy } from '@/shared/infra/auth/policies/product-model/read-product-model-prices.policy'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { ModelCodeQueryDto } from '@/modules/product-model/application/dtos/model-code-query.dto'
import { CodeSuggestionDto } from '@/shared/application/dtos/code-suggestion.dto'
import { GetAllProductModelUseCase } from '@/modules/product-model/application/use-cases/get-all/get-all-product-model.use-case'

@ApiTags('Product Models')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('product-models')
export class ProductModelController {
  constructor(
    private readonly createProductModelUseCase: CreateProductModelUseCase,
    private readonly updateProductModelUseCase: UpdateProductModelUseCase,
    private readonly deleteProductModelUseCase: DeleteProductModelUseCase,
    private readonly getAllProductModelUseCase: GetAllProductModelUseCase,
    private readonly getOneProductModelUseCase: GetOneProductModelUseCase,
    private readonly getModelPricesUseCase: GetModelPricesUseCase,
    private readonly setPublicationUseCase: SetProductModelPublicationUseCase,
    private readonly setFeaturedUseCase: SetProductModelFeaturedUseCase,
    private readonly setSortOrderUseCase: SetProductModelSortOrderUseCase,
    private readonly replaceImagesUseCase: ReplaceProductModelImagesUseCase,
    private readonly setSlugUseCase: SetProductModelSlugUseCase,
    private readonly mediaService: MediaService,
    @Inject('ProductModelRepository')
    private readonly productModelRepository: ProductModelRepository,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary: 'Suggest a free code for a model name',
    operationId: 'suggestProductModelCode'
  })
  @ApiResponse({ status: 200, type: CodeSuggestionDto })
  @CheckPolicies(new CreateProductModelPolicy())
  @HttpCode(200)
  @Get('code-suggestion')
  async suggestCode(
    @Query() query: ModelCodeQueryDto
  ): Promise<CodeSuggestionDto> {
    const { taken, ...input } = query
    return {
      code: await this.productModelRepository.suggestCode({
        ...input,
        taken: taken?.split(',').map((code) => code.trim().toUpperCase())
      })
    }
  }

  @ApiOperation({
    summary: 'Create a pre-signed S3 upload (POST policy) for a model image',
    operationId: 'createProductModelImageUploadUrl'
  })
  @ApiBody({ type: CreateImageUploadUrlDto })
  @ApiResponse({
    status: 200,
    description: 'Upload policy generated',
    type: ImageUploadUrlResponseDto
  })
  @ApiResponse({ status: 400, description: 'Invalid content type' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new CreateProductModelPolicy())
  @HttpCode(200)
  @Post('images/upload-url')
  async createImageUploadUrl(
    @Body() dto: CreateImageUploadUrlDto
  ): Promise<ImageUploadUrlResponseDto> {
    return await this.mediaService.createUploadPolicy(dto.contentType)
  }

  @ApiOperation({
    summary: 'Get all product models',
    operationId: 'getAllProductModels'
  })
  @ApiResponse({
    status: 200,
    description:
      'List of product models returned successfully (favorites only for ADMIN)',
    type: [ProductModelListItemDto]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadProductModelPolicy())
  @HttpCode(200)
  @Get()
  async getAll(@CurrentUser() user: UserPayload) {
    this.logger.log(
      `Getting all product models - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.getAllProductModelUseCase.execute(user)
  }

  @ApiOperation({
    summary: 'Faixa e detalhe de preços por modelo (derivados das peças)',
    description:
      'Só admin e assistente. Traz preço de venda, quantidade, lotes e fornecedores; nunca o custo.',
    operationId: 'getProductModelPrices'
  })
  @ApiResponse({
    status: 200,
    description: 'Preços por modelo',
    type: [ModelPricesDto]
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadProductModelPricesPolicy())
  @HttpCode(200)
  @Get('prices')
  async getPrices(): Promise<ModelPricesDto[]> {
    return await this.getModelPricesUseCase.execute()
  }

  @ApiOperation({
    summary: 'Get a specific product model',
    operationId: 'getOneProductModel'
  })
  @ApiParam({ name: 'id', description: 'Product model ID' })
  @ApiResponse({
    status: 200,
    description: 'Product model found successfully',
    type: ProductModel
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Product model not found' })
  @CheckPolicies(new ReadProductModelPolicy())
  @HttpCode(200)
  @Get(':id')
  async getOne(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.log(
      `Getting product model ${id} - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.getOneProductModelUseCase.execute(id)
  }

  @ApiOperation({
    summary: 'Create a new product model',
    operationId: 'createProductModel'
  })
  @ApiBody({ type: CreateProductModelDto })
  @ApiResponse({
    status: 201,
    description: 'Product model created successfully',
    type: ProductModel
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new CreateProductModelPolicy())
  @HttpCode(201)
  @Post()
  async create(
    @Body() dto: CreateProductModelDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Creating new product model - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.createProductModelUseCase.execute(dto)
  }

  @ApiOperation({
    summary: 'Publish or unpublish a product model in the catalog',
    operationId: 'setProductModelPublication'
  })
  @ApiParam({ name: 'id', description: 'Product model ID' })
  @ApiBody({ type: SetProductModelPublicationDto })
  @ApiResponse({
    status: 200,
    description: 'Product model updated successfully',
    type: ProductModel
  })
  @ApiResponse({ status: 400, description: 'Invalid data' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied (admin only)' })
  @ApiResponse({ status: 404, description: 'Product model not found' })
  @CheckPolicies(new ManageProductModelCatalogPolicy())
  @HttpCode(200)
  @Patch(':id/publication')
  async setProductModelPublication(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: SetProductModelPublicationDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Setting catalog publication of product model ${id} - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.setPublicationUseCase.execute(
      id,
      dto.published,
      dto.publishAt ? new Date(dto.publishAt) : undefined
    )
  }

  @ApiOperation({
    summary: 'Highlight or un-highlight a product model in the catalog',
    operationId: 'setProductModelFeatured'
  })
  @ApiParam({ name: 'id', description: 'Product model ID' })
  @ApiBody({ type: SetProductModelFeaturedDto })
  @ApiResponse({
    status: 200,
    description: 'Product model updated successfully',
    type: ProductModel
  })
  @ApiResponse({ status: 400, description: 'Invalid data' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied (admin only)' })
  @ApiResponse({ status: 404, description: 'Product model not found' })
  @CheckPolicies(new ManageProductModelCatalogPolicy())
  @HttpCode(200)
  @Patch(':id/featured')
  async setProductModelFeatured(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: SetProductModelFeaturedDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Setting featured flag of product model ${id} - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.setFeaturedUseCase.execute(id, dto.featured)
  }

  @ApiOperation({
    summary: 'Set the catalog sort order of a product model',
    operationId: 'setProductModelSortOrder'
  })
  @ApiParam({ name: 'id', description: 'Product model ID' })
  @ApiBody({ type: SetProductModelSortOrderDto })
  @ApiResponse({
    status: 200,
    description: 'Product model updated successfully',
    type: ProductModel
  })
  @ApiResponse({ status: 400, description: 'Invalid data' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied (admin only)' })
  @ApiResponse({ status: 404, description: 'Product model not found' })
  @CheckPolicies(new ManageProductModelCatalogPolicy())
  @HttpCode(200)
  @Patch(':id/sort-order')
  async setProductModelSortOrder(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: SetProductModelSortOrderDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Setting sort order of product model ${id} - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.setSortOrderUseCase.execute(id, dto.sortOrder)
  }

  @ApiOperation({
    summary: 'Replace the image gallery of a product model',
    operationId: 'replaceProductModelImages'
  })
  @ApiParam({ name: 'id', description: 'Product model ID' })
  @ApiBody({ type: ReplaceProductModelImagesDto })
  @ApiResponse({
    status: 200,
    description: 'Product model updated successfully',
    type: ProductModel
  })
  @ApiResponse({ status: 400, description: 'Invalid data' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied (admin only)' })
  @ApiResponse({ status: 404, description: 'Product model not found' })
  @CheckPolicies(new ManageProductModelCatalogPolicy())
  @HttpCode(200)
  @Put(':id/images')
  async replaceProductModelImages(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: ReplaceProductModelImagesDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Replacing gallery of product model ${id} - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.replaceImagesUseCase.execute(id, dto.images)
  }

  @ApiOperation({
    summary: 'Edit the catalog slug of a product model',
    operationId: 'setProductModelSlug'
  })
  @ApiParam({ name: 'id', description: 'Product model ID' })
  @ApiBody({ type: SetProductModelSlugDto })
  @ApiResponse({
    status: 200,
    description: 'Product model updated successfully',
    type: ProductModel
  })
  @ApiResponse({ status: 400, description: 'Invalid data' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied (admin only)' })
  @ApiResponse({ status: 404, description: 'Product model not found' })
  @CheckPolicies(new ManageProductModelCatalogPolicy())
  @HttpCode(200)
  @Patch(':id/slug')
  async setProductModelSlug(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: SetProductModelSlugDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Setting slug of product model ${id} - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.setSlugUseCase.execute(id, dto.slug)
  }

  @ApiOperation({
    summary: 'Update a product model',
    operationId: 'updateProductModel'
  })
  @ApiParam({ name: 'id', description: 'Product model ID' })
  @ApiBody({ type: UpdateProductModelDto })
  @ApiResponse({
    status: 200,
    description: 'Product model updated successfully',
    type: ProductModel
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new UpdateProductModelPolicy())
  @HttpCode(200)
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: UUID,
    @Body() dto: UpdateProductModelDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Updating product model ${id} - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.updateProductModelUseCase.execute(id, dto)
  }

  @ApiOperation({
    summary: 'Delete a product model',
    operationId: 'deleteProductModel'
  })
  @ApiParam({ name: 'id', description: 'Product model ID' })
  @ApiResponse({
    status: 204,
    description: 'Product model deleted successfully'
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new DeleteProductModelPolicy())
  @HttpCode(204)
  @Delete(':id')
  async delete(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.warn(
      `Deleting product model ${id} - Requested by user ${user.id}`,
      'ProductModelController'
    )
    return await this.deleteProductModelUseCase.execute(id)
  }
}
