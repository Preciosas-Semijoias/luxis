import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import { ModelSupplierComparisonDto } from '@/modules/specs/application/dto/specs-comparison.dto'
import { GetModelSupplierComparisonUseCase } from '@/modules/specs/application/use-cases/get-model-supplier-comparison.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { ManageQualityPolicy } from '@/shared/infra/auth/policies/quality/manage-quality.policy'

@ApiTags('Specs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('specs')
export class SpecsComparisonController {
  constructor(
    private readonly comparisonUseCase: GetModelSupplierComparisonUseCase
  ) {}

  @ApiOperation({
    summary: 'Compare the suppliers of a model (agreed spec vs what arrived)',
    operationId: 'getModelSupplierComparison'
  })
  @ApiParam({ name: 'modelId', type: String })
  @ApiResponse({ status: 200, type: [ModelSupplierComparisonDto] })
  @ApiResponse({ status: 404, description: 'Model not found' })
  @CheckPolicies(new ManageQualityPolicy())
  @Get('models/:modelId/comparison')
  async comparison(
    @Param('modelId', ParseUUIDPipe) modelId: UUID
  ): Promise<ModelSupplierComparisonDto[]> {
    return await this.comparisonUseCase.execute(modelId)
  }
}
