import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
import type { CampaignDto } from '@/modules/campaign/application/dtos/campaign.dto'
import { toCampaignDto } from '@/modules/campaign/application/mappers/campaign.mapper'
import {
  CAMPAIGN_REPOSITORY,
  type CampaignRepository
} from '@/modules/campaign/domain/repositories/campaign.repository'

@Injectable()
export class GetCampaignUseCase {
  constructor(
    @Inject(CAMPAIGN_REPOSITORY) private readonly campaigns: CampaignRepository
  ) {}

  async execute(id: UUID, now: Date = new Date()): Promise<CampaignDto> {
    const c = await this.campaigns.findById(id)
    if (!c) throw new NotFoundException('Campanha não encontrada.')
    return toCampaignDto(c, now)
  }
}
