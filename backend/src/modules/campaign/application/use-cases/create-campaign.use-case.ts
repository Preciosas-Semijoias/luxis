import { Inject, Injectable } from '@nestjs/common'
import type {
  CampaignDto,
  CreateCampaignDto
} from '@/modules/campaign/application/dtos/campaign.dto'
import { toCampaignDto } from '@/modules/campaign/application/mappers/campaign.mapper'
import { normalizeCampaign } from '@/modules/campaign/application/services/normalize-campaign'
import { assertCampaignImages } from '@/modules/campaign/application/services/campaign-images'
import {
  CAMPAIGN_REPOSITORY,
  type CampaignRepository
} from '@/modules/campaign/domain/repositories/campaign.repository'
import { MediaService } from '@/shared/infra/media/media.service'
import type { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

@Injectable()
export class CreateCampaignUseCase {
  constructor(
    @Inject(CAMPAIGN_REPOSITORY) private readonly campaigns: CampaignRepository,
    private readonly media: MediaService
  ) {}

  async execute(
    user: UserPayload,
    dto: CreateCampaignDto,
    now: Date = new Date()
  ): Promise<CampaignDto> {
    const data = normalizeCampaign(dto)
    assertCampaignImages(this.media, data)
    const created = await this.campaigns.create(data, user.id)
    return toCampaignDto(created, now)
  }
}
