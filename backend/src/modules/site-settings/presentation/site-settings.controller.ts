import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  UseGuards
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger'
import { UpdateSiteSettingsDto } from '@/modules/site-settings/application/dtos/update-site-settings.dto'
import { GetSiteSettingsUseCase } from '@/modules/site-settings/application/use-cases/get-site-settings.use-case'
import { UpdateSiteSettingsUseCase } from '@/modules/site-settings/application/use-cases/update-site-settings.use-case'
import { SiteSettings } from '@/modules/site-settings/domain/entities/site-settings.entity'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ReadSiteSettingsPolicy } from '@/shared/infra/auth/policies/site-settings/read-site-settings.policy'
import { UpdateSiteSettingsPolicy } from '@/shared/infra/auth/policies/site-settings/update-site-settings.policy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'

@ApiTags('Site settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('site-settings')
export class SiteSettingsController {
  constructor(
    private readonly getSiteSettingsUseCase: GetSiteSettingsUseCase,
    private readonly updateSiteSettingsUseCase: UpdateSiteSettingsUseCase,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary: 'Get site settings',
    operationId: 'getSiteSettings'
  })
  @ApiResponse({
    status: 200,
    description: 'Site settings returned successfully',
    type: SiteSettings
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ReadSiteSettingsPolicy())
  @HttpCode(200)
  @Get()
  async get(@CurrentUser() user: UserPayload) {
    this.logger.log(
      `Getting site settings - Requested by user ${user.id}`,
      'SiteSettingsController'
    )
    return await this.getSiteSettingsUseCase.execute()
  }

  @ApiOperation({
    summary: 'Update site settings',
    operationId: 'updateSiteSettings'
  })
  @ApiBody({ type: UpdateSiteSettingsDto })
  @ApiResponse({
    status: 200,
    description: 'Site settings updated successfully',
    type: SiteSettings
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new UpdateSiteSettingsPolicy())
  @HttpCode(200)
  @Patch()
  async update(
    @Body() dto: UpdateSiteSettingsDto,
    @CurrentUser() user: UserPayload
  ) {
    this.logger.log(
      `Updating site settings - Requested by user ${user.id}`,
      'SiteSettingsController'
    )
    return await this.updateSiteSettingsUseCase.execute(dto)
  }
}
