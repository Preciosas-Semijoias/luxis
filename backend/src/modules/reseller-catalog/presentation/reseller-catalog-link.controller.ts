import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  UseGuards
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger'
import { CatalogLinkResponseDto } from '@/modules/reseller-catalog/application/dtos/reseller-catalog.dto'
import { ManageCatalogLinkUseCase } from '@/modules/reseller-catalog/application/use-cases/manage-catalog-link.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ManageCatalogLinkPolicy } from '@/shared/infra/auth/policies/user/manage-catalog-link.policy'
import { CustomLogger } from '@/shared/infra/logging/logger.service'

/** O código é uma credencial do link: não vai para o log. */
@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('users/me/catalog-link')
export class ResellerCatalogLinkController {
  constructor(
    private readonly manageCatalogLink: ManageCatalogLinkUseCase,
    private readonly logger: CustomLogger
  ) {}

  @ApiOperation({
    summary: 'Get my catalog link code (RESELLER only)',
    operationId: 'getMyCatalogLink'
  })
  @ApiResponse({ status: 200, type: CatalogLinkResponseDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Only resellers' })
  @CheckPolicies(new ManageCatalogLinkPolicy())
  @Get()
  async get(@CurrentUser() user: UserPayload): Promise<CatalogLinkResponseDto> {
    return await this.manageCatalogLink.get(user)
  }

  @ApiOperation({
    summary: 'Generate a new catalog link code; the previous one stops working',
    operationId: 'rotateMyCatalogLink'
  })
  @ApiResponse({ status: 200, type: CatalogLinkResponseDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Only resellers' })
  @ApiResponse({ status: 409, description: 'PHONE_REQUIRED' })
  @CheckPolicies(new ManageCatalogLinkPolicy())
  @HttpCode(200)
  @Post()
  async rotate(
    @CurrentUser() user: UserPayload
  ): Promise<CatalogLinkResponseDto> {
    this.logger.log(
      `Catalog link rotated - Requested by user ${user.id}`,
      'ResellerCatalogLinkController'
    )
    return await this.manageCatalogLink.rotate(user)
  }

  @ApiOperation({
    summary: 'Disable my catalog link',
    operationId: 'disableMyCatalogLink'
  })
  @ApiResponse({ status: 200, type: CatalogLinkResponseDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Only resellers' })
  @CheckPolicies(new ManageCatalogLinkPolicy())
  @Delete()
  async disable(
    @CurrentUser() user: UserPayload
  ): Promise<CatalogLinkResponseDto> {
    this.logger.log(
      `Catalog link disabled - Requested by user ${user.id}`,
      'ResellerCatalogLinkController'
    )
    return await this.manageCatalogLink.disable(user)
  }
}
