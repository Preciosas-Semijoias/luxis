import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
import type { CampaignWrite } from '@/modules/campaign/domain/campaign.types'
import type {
  CampaignDto,
  UpdateCampaignDto
} from '@/modules/campaign/application/dtos/campaign.dto'
import { toCampaignDto } from '@/modules/campaign/application/mappers/campaign.mapper'
import {
  applyExtend,
  applyShorten,
  planWindowChange
} from '@/modules/campaign/application/services/campaign-window'
import {
  assertCampaignImages,
  replacedImageUrls
} from '@/modules/campaign/application/services/campaign-images'
import { normalizeCampaign } from '@/modules/campaign/application/services/normalize-campaign'
import { deleteUnreferencedImages } from '@/shared/infra/media/delete-unreferenced-images'
import { MediaService } from '@/shared/infra/media/media.service'
import {
  CAMPAIGN_REPOSITORY,
  type CampaignRepository,
  type OfferWrites
} from '@/modules/campaign/domain/repositories/campaign.repository'

const key = (o: { kind: string; id: string }) => `${o.kind}:${o.id}`

@Injectable()
export class UpdateCampaignUseCase {
  constructor(
    @Inject(CAMPAIGN_REPOSITORY) private readonly campaigns: CampaignRepository,
    private readonly media: MediaService
  ) {}

  /**
   * Sem mudança de janela nem de vínculos: só reescreve a campanha. Com ela,
   * numa transação: encurtar recorta as ofertas ligadas que passariam (menos
   * `unlinkOffers`), estender acompanha só as de `extendOffers`, e oferta
   * inteiramente fora da nova janela sai do vínculo mantendo as datas.
   */
  async execute(
    id: UUID,
    dto: UpdateCampaignDto,
    now: Date = new Date()
  ): Promise<CampaignDto> {
    const current = await this.campaigns.findById(id)
    if (!current) throw new NotFoundException('Campanha não encontrada.')
    const data = normalizeCampaign(dto, current)
    assertCampaignImages(this.media, data, current)
    const windowChanged =
      data.startsAt.getTime() !== current.startsAt.getTime() ||
      data.endsAt.getTime() !== current.endsAt.getTime()
    const unlink = new Set((dto.unlinkOffers ?? []).map(key))
    const extend = new Set((dto.extendOffers ?? []).map(key))

    const updated =
      !windowChanged && unlink.size === 0
        ? await this.campaigns.update(id, data)
        : await this.saveWithOffers(id, data, unlink, extend)
    if (!updated) throw new NotFoundException('Campanha não encontrada.')
    // imagem trocada ou removida: apaga do S3 se nenhuma campanha a usa mais
    await deleteUnreferencedImages(
      this.campaigns,
      this.media,
      replacedImageUrls(current, data)
    )
    return toCampaignDto(updated, now)
  }

  private saveWithOffers(
    id: UUID,
    data: CampaignWrite,
    unlink: Set<string>,
    extend: Set<string>
  ) {
    return this.campaigns.updateWithOffers(
      id,
      data,
      (offers, old): OfferWrites => {
        const plan = planWindowChange(old, offers, data)
        const rewrite: OfferWrites['rewrite'] = []
        for (const o of plan.shorten)
          if (!unlink.has(key(o)))
            rewrite.push({ offer: o, window: applyShorten(o, data) })
        for (const o of plan.extendable)
          if (extend.has(key(o)) && !unlink.has(key(o)))
            rewrite.push({ offer: o, window: applyExtend(o, old, data) })
        const toUnlink = offers.filter(
          (o) =>
            unlink.has(key(o)) || plan.outside.some((x) => key(x) === key(o))
        )
        return { rewrite, unlink: toUnlink }
      }
    )
  }
}
