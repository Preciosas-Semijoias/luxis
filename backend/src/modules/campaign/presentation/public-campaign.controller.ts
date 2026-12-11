import { Controller, Get, Header, HttpCode } from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { PublicCampaignDto } from '@/modules/campaign/application/dtos/campaign.dto'
import { GetActiveCampaignUseCase } from '@/modules/campaign/application/use-cases/get-active-campaign.use-case'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'

/**
 * Cache HTTP curto: o site revalida a cada 60 s, e a campanha precisa entrar e
 * sair perto da data (sem cache em memória por cima, a consulta é indexada).
 */
export const CAMPAIGN_CACHE_CONTROL =
  'public, max-age=15, stale-while-revalidate=30'

/** Campanha ativa para o site (sem autenticação). Só dados públicos. */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 120, ttl: 60000 } })
@Controller('public/v1/campaign')
export class PublicCampaignController {
  constructor(private readonly activeUseCase: GetActiveCampaignUseCase) {}

  @ApiOperation({
    summary: 'Active campaign (theme, header and home block) or null',
    description:
      'Devolve a campanha ativa agora, com `theme` (variáveis `--color-*` resolvidas pelo backend a partir do catálogo fechado de paletas), ou `null`. Nunca traz id, autoria nem datas de criação.',
    operationId: 'getActiveCampaign'
  })
  @ApiResponse({ status: 200, type: PublicCampaignDto })
  @Header('Cache-Control', CAMPAIGN_CACHE_CONTROL)
  @HttpCode(200)
  @Get('active')
  async active(): Promise<PublicCampaignDto | null> {
    return this.activeUseCase.execute()
  }
}
