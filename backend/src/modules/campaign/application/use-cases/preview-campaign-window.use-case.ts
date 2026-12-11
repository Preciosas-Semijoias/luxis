import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import type { UUID } from 'crypto'
import type {
  CampaignOfferRefDto,
  CampaignWindowPreviewDto,
  WindowPreviewDto
} from '@/modules/campaign/application/dtos/campaign.dto'
import { planWindowChange } from '@/modules/campaign/application/services/campaign-window'
import type { OfferRef } from '@/modules/campaign/domain/campaign.types'
import {
  CAMPAIGN_REPOSITORY,
  type CampaignRepository
} from '@/modules/campaign/domain/repositories/campaign.repository'

const toRef = (o: OfferRef): CampaignOfferRefDto => ({
  kind: o.kind,
  id: o.id,
  name: o.name,
  startsAt: o.startsAt,
  endsAt: o.endsAt
})

@Injectable()
export class PreviewCampaignWindowUseCase {
  constructor(
    @Inject(CAMPAIGN_REPOSITORY) private readonly campaigns: CampaignRepository
  ) {}

  /** Não grava: mostra o que a nova janela faria com as ofertas ligadas e se cruza outra campanha. */
  async execute(
    id: UUID,
    dto: WindowPreviewDto
  ): Promise<CampaignWindowPreviewDto> {
    const campaign = await this.campaigns.findById(id)
    if (!campaign) throw new NotFoundException('Campanha não encontrada.')
    if (dto.endsAt.getTime() <= dto.startsAt.getTime())
      throw new BadRequestException('O término deve ser depois do início.')
    const offers = await this.campaigns.findLinkedOffers(id)
    const plan = planWindowChange(campaign, offers, dto)
    const conflict = campaign.archivedAt
      ? null
      : await this.campaigns.findOverlap(dto.startsAt, dto.endsAt, id)
    return {
      shorten: plan.shorten.map(toRef),
      extendable: plan.extendable.map(toRef),
      outside: plan.outside.map(toRef),
      conflict
    }
  }
}
