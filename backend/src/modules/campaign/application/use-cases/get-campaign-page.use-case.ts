import { Inject, Injectable } from '@nestjs/common'
import type {
  CampaignPageDto,
  CampaignPageQueryDto
} from '@/modules/campaign/application/dtos/campaign.dto'
import { toCampaignDto } from '@/modules/campaign/application/mappers/campaign.mapper'
import {
  CAMPAIGN_REPOSITORY,
  type CampaignRepository
} from '@/modules/campaign/domain/repositories/campaign.repository'

@Injectable()
export class GetCampaignPageUseCase {
  constructor(
    @Inject(CAMPAIGN_REPOSITORY) private readonly campaigns: CampaignRepository
  ) {}

  async execute(
    query: CampaignPageQueryDto,
    now: Date = new Date()
  ): Promise<CampaignPageDto> {
    const page = query.page ?? 1
    const limit = query.limit ?? 20
    const { items, total } = await this.campaigns.findPage(
      {
        status: query.status,
        archived: query.archived,
        q: query.q?.trim() || undefined,
        page,
        limit
      },
      now
    )
    return {
      items: items.map((c) => toCampaignDto(c, now)),
      total,
      page,
      limit
    }
  }
}
