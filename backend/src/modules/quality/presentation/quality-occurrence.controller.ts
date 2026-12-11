import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
  OpenQualityOccurrenceDto,
  QualityOccurrenceDto,
  QualityOccurrenceQueryDto
} from '@/modules/quality/application/dtos/quality-occurrence.dto'
import { DiscardQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/discard-quality-occurrence.use-case'
import { CancelQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/cancel-quality-occurrence.use-case'
import { ListQualityOccurrencesUseCase } from '@/modules/quality/application/use-cases/list-quality-occurrences.use-case'
import { OpenQualityOccurrenceUseCase } from '@/modules/quality/application/use-cases/open-quality-occurrence.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ManageQualityPolicy } from '@/shared/infra/auth/policies/quality/manage-quality.policy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'

@ApiTags('Quality')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('quality/occurrences')
export class QualityOccurrenceController {
  constructor(
    private readonly openUseCase: OpenQualityOccurrenceUseCase,
    private readonly cancelUseCase: CancelQualityOccurrenceUseCase,
    private readonly discardUseCase: DiscardQualityOccurrenceUseCase,
    private readonly listUseCase: ListQualityOccurrencesUseCase,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary: 'Open a quality occurrence (piece goes to quarantine)',
    operationId: 'openQualityOccurrence'
  })
  @ApiResponse({ status: 201, type: QualityOccurrenceDto })
  @ApiResponse({ status: 404, description: 'Piece not found' })
  @ApiResponse({
    status: 409,
    description: 'Piece not in stock or already has an open occurrence'
  })
  @CheckPolicies(new ManageQualityPolicy())
  @Post()
  async open(
    @Body() dto: OpenQualityOccurrenceDto,
    @CurrentUser() user: UserPayload
  ): Promise<QualityOccurrenceDto> {
    this.logger.warn(
      `Opening quality occurrence for product ${dto.productId} - Requested by user ${user.id}`,
      'QualityOccurrenceController'
    )
    return await this.openUseCase.execute(dto, user.id)
  }

  @ApiOperation({
    summary: 'Cancel an open quality occurrence (piece returns to stock)',
    operationId: 'cancelQualityOccurrence'
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 204, description: 'Occurrence cancelled' })
  @ApiResponse({ status: 404, description: 'Occurrence not found' })
  @ApiResponse({ status: 409, description: 'Occurrence cannot be cancelled' })
  @CheckPolicies(new ManageQualityPolicy())
  @HttpCode(204)
  @Post(':id/cancel')
  async cancel(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ): Promise<void> {
    this.logger.warn(
      `Cancelling quality occurrence ${id} - Requested by user ${user.id}`,
      'QualityOccurrenceController'
    )
    await this.cancelUseCase.execute(id)
  }

  @ApiOperation({
    summary: 'Direct loss without dispatch (piece becomes LOST)',
    operationId: 'discardQualityOccurrence'
  })
  @ApiParam({ name: 'id', type: String })
  @ApiResponse({ status: 201, type: QualityOccurrenceDto })
  @ApiResponse({ status: 404, description: 'Occurrence not found' })
  @ApiResponse({
    status: 409,
    description: 'Occurrence not open or piece not in quarantine'
  })
  @CheckPolicies(new ManageQualityPolicy())
  @Post(':id/discard')
  async discard(
    @Param('id', ParseUUIDPipe) id: UUID,
    @CurrentUser() user: UserPayload
  ): Promise<QualityOccurrenceDto> {
    this.logger.warn(
      `Discarding quality occurrence ${id} as direct loss - Requested by user ${user.id}`,
      'QualityOccurrenceController'
    )
    return await this.discardUseCase.execute(id)
  }

  @ApiOperation({
    summary: 'List quality occurrences with product, model, batch and supplier',
    operationId: 'listQualityOccurrences'
  })
  @ApiResponse({ status: 200, type: [QualityOccurrenceDto] })
  @CheckPolicies(new ManageQualityPolicy())
  @Get()
  async list(
    @Query() query: QualityOccurrenceQueryDto
  ): Promise<QualityOccurrenceDto[]> {
    return await this.listUseCase.execute(query)
  }
}
