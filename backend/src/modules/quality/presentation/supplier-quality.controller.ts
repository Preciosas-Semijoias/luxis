import { Controller, Get, UseGuards } from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger'
import { SupplierQualityDto } from '@/modules/quality/application/dtos/supplier-quality.dto'
import { GetSupplierQualitySummaryUseCase } from '@/modules/quality/application/use-cases/get-supplier-quality-summary.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { ManageQualityPolicy } from '@/shared/infra/auth/policies/quality/manage-quality.policy'

@ApiTags('Quality')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('quality/suppliers')
export class SupplierQualityController {
  constructor(
    private readonly summaryUseCase: GetSupplierQualitySummaryUseCase
  ) {}

  @ApiOperation({
    summary: 'Quality summary per supplier (open, overdue, outcomes, cost)',
    operationId: 'getSupplierQualitySummary'
  })
  @ApiResponse({ status: 200, type: [SupplierQualityDto] })
  @CheckPolicies(new ManageQualityPolicy())
  @Get()
  async summary(): Promise<SupplierQualityDto[]> {
    return await this.summaryUseCase.execute()
  }
}
