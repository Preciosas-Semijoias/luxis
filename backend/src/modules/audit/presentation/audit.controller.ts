import { Controller, Get, HttpCode, Query, UseGuards } from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger'
import {
  AuditLogPageDto,
  AuditLogQueryDto
} from '@/modules/audit/application/dtos/audit-log.dto'
import { ListAuditLogUseCase } from '@/modules/audit/application/use-cases/list-audit-log.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { ReadAuditLogPolicy } from '@/shared/infra/auth/policies/audit/read-audit-log.policy'

@ApiTags('Audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('audit-log')
export class AuditController {
  constructor(private readonly listUseCase: ListAuditLogUseCase) {}

  @ApiOperation({
    summary: 'Action history (admin)',
    operationId: 'getAuditLog'
  })
  @ApiResponse({ status: 200, type: AuditLogPageDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadAuditLogPolicy())
  @HttpCode(200)
  @Get()
  async list(@Query() query: AuditLogQueryDto): Promise<AuditLogPageDto> {
    return this.listUseCase.execute(query)
  }
}
