import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger'
import { UUID } from 'crypto'
import {
  ModelSupplierSpecDto,
  UpsertModelSupplierSpecDto
} from '@/modules/specs/application/dto/model-supplier-spec.dto'
import { DeleteModelSupplierSpecUseCase } from '@/modules/specs/application/use-cases/delete-model-supplier-spec.use-case'
import { ListModelSupplierSpecsUseCase } from '@/modules/specs/application/use-cases/list-model-supplier-specs.use-case'
import { UpsertModelSupplierSpecUseCase } from '@/modules/specs/application/use-cases/upsert-model-supplier-spec.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ManageQualityPolicy } from '@/shared/infra/auth/policies/quality/manage-quality.policy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'

@ApiTags('Specs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('specs/models')
export class ModelSupplierSpecController {
  constructor(
    private readonly listUseCase: ListModelSupplierSpecsUseCase,
    private readonly upsertUseCase: UpsertModelSupplierSpecUseCase,
    private readonly deleteUseCase: DeleteModelSupplierSpecUseCase,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary: 'List the agreed specs of a model, one per supplier',
    operationId: 'listModelSupplierSpecs'
  })
  @ApiParam({ name: 'modelId', type: String })
  @ApiResponse({ status: 200, type: [ModelSupplierSpecDto] })
  @CheckPolicies(new ManageQualityPolicy())
  @Get(':modelId/suppliers')
  async list(
    @Param('modelId', ParseUUIDPipe) modelId: UUID
  ): Promise<ModelSupplierSpecDto[]> {
    return await this.listUseCase.execute(modelId)
  }

  @ApiOperation({
    summary: 'Create or update the agreed spec of a model with a supplier',
    operationId: 'upsertModelSupplierSpec'
  })
  @ApiParam({ name: 'modelId', type: String })
  @ApiParam({ name: 'supplierId', type: String })
  @ApiResponse({ status: 200, type: ModelSupplierSpecDto })
  @ApiResponse({ status: 404, description: 'Model or supplier not found' })
  @ApiResponse({ status: 422, description: 'Invalid values' })
  @CheckPolicies(new ManageQualityPolicy())
  @Put(':modelId/suppliers/:supplierId')
  async upsert(
    @Param('modelId', ParseUUIDPipe) modelId: UUID,
    @Param('supplierId', ParseUUIDPipe) supplierId: UUID,
    @Body() dto: UpsertModelSupplierSpecDto,
    @CurrentUser() user: UserPayload
  ): Promise<ModelSupplierSpecDto> {
    this.logger.warn(
      `Upserting spec of model ${modelId} with supplier ${supplierId} - Requested by user ${user.id}`,
      'ModelSupplierSpecController'
    )
    return await this.upsertUseCase.execute(modelId, supplierId, dto)
  }

  @ApiOperation({
    summary: 'Remove the agreed spec of a model with a supplier',
    operationId: 'deleteModelSupplierSpec'
  })
  @ApiParam({ name: 'modelId', type: String })
  @ApiParam({ name: 'supplierId', type: String })
  @ApiResponse({ status: 204, description: 'Spec removed' })
  @ApiResponse({ status: 404, description: 'Spec not found' })
  @CheckPolicies(new ManageQualityPolicy())
  @HttpCode(204)
  @Delete(':modelId/suppliers/:supplierId')
  async remove(
    @Param('modelId', ParseUUIDPipe) modelId: UUID,
    @Param('supplierId', ParseUUIDPipe) supplierId: UUID,
    @CurrentUser() user: UserPayload
  ): Promise<void> {
    this.logger.warn(
      `Removing spec of model ${modelId} with supplier ${supplierId} - Requested by user ${user.id}`,
      'ModelSupplierSpecController'
    )
    await this.deleteUseCase.execute(modelId, supplierId)
  }
}
