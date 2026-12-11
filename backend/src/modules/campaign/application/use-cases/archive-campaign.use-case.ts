import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import type { UUID } from 'crypto'
import type { CampaignDto } from '@/modules/campaign/application/dtos/campaign.dto'
import { toCampaignDto } from '@/modules/campaign/application/mappers/campaign.mapper'
import { CampaignStatus } from '@/modules/campaign/domain/campaign.types'
import {
  CAMPAIGN_REPOSITORY,
  type CampaignRepository
} from '@/modules/campaign/domain/repositories/campaign.repository'
import { computeCampaignStatus } from '@/modules/campaign/domain/services/campaign-status'

@Injectable()
export class ArchiveCampaignUseCase {
  constructor(
    @Inject(CAMPAIGN_REPOSITORY) private readonly campaigns: CampaignRepository
  ) {}

  /** Esconde da lista padrão; só campanha encerrada ou agendada. Os vínculos permanecem. */
  async execute(id: UUID, now: Date = new Date()): Promise<CampaignDto> {
    const c = await this.campaigns.findById(id)
    if (!c) throw new NotFoundException('Campanha não encontrada.')
    if (computeCampaignStatus(c, now) === CampaignStatus.ACTIVE) {
      throw new ConflictException({
        statusCode: 409,
        code: 'CAMPAIGN_NOT_ARCHIVABLE',
        message:
          'Campanha ativa não pode ser arquivada: encerre antes ou espere o fim.'
      })
    }
    const archived = await this.campaigns.archive(id, now)
    if (!archived) throw new NotFoundException('Campanha não encontrada.')
    return toCampaignDto(archived, now)
  }
}
