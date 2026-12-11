import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
import {
  CAMPAIGN_NAME_MAX,
  type CampaignDraftDto
} from '@/modules/campaign/application/dtos/campaign.dto'
import { toCampaignDraft } from '@/modules/campaign/application/mappers/campaign.mapper'
import {
  CAMPAIGN_REPOSITORY,
  type CampaignRepository
} from '@/modules/campaign/domain/repositories/campaign.repository'

const SUFFIX = ' (cópia)'

@Injectable()
export class DuplicateCampaignUseCase {
  constructor(
    @Inject(CAMPAIGN_REPOSITORY) private readonly campaigns: CampaignRepository
  ) {}

  /** Rascunho para o formulário (nada é gravado): mesma paleta, cabeçalho e home, nome "(cópia)", datas vazias. */
  async execute(id: UUID): Promise<CampaignDraftDto> {
    const c = await this.campaigns.findById(id)
    if (!c) throw new NotFoundException('Campanha não encontrada.')
    return toCampaignDraft(
      c,
      `${c.name.slice(0, CAMPAIGN_NAME_MAX - SUFFIX.length)}${SUFFIX}`
    )
  }
}
