import { Controller, Get, Header, HttpCode } from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { PublicSiteSettingsDto } from '@/modules/site-settings/application/dtos/public-site-settings.dto'
import { GetSiteSettingsUseCase } from '@/modules/site-settings/application/use-cases/get-site-settings.use-case'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'

/**
 * Rota pública do site institucional. O throttling global (ThrottlerGuard)
 * continua valendo; não há prefixo global no app, então o caminho completo
 * vive no próprio controller.
 */
@ApiTags('public')
@Public()
@Controller('public/v1/site-settings')
export class PublicSiteSettingsController {
  constructor(
    private readonly getSiteSettingsUseCase: GetSiteSettingsUseCase
  ) {}

  @ApiOperation({
    summary: 'Get public site settings',
    operationId: 'getPublicSiteSettings'
  })
  @ApiResponse({
    status: 200,
    description: 'Public site settings returned successfully',
    type: PublicSiteSettingsDto
  })
  @Header('Cache-Control', 'public, max-age=60')
  @HttpCode(200)
  @Get()
  async get(): Promise<PublicSiteSettingsDto> {
    const settings = await this.getSiteSettingsUseCase.execute()
    return {
      adminWhatsapp: settings.adminWhatsapp,
      instagramUrl: settings.instagramUrl,
      businessName: settings.businessName
    }
  }
}
