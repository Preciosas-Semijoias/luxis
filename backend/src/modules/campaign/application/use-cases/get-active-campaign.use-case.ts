import { Inject, Injectable } from '@nestjs/common'
import type { PublicCampaignDto } from '@/modules/campaign/application/dtos/campaign.dto'
import {
  CAMPAIGN_REPOSITORY,
  type CampaignRepository
} from '@/modules/campaign/domain/repositories/campaign.repository'
import type { Campaign } from '@/modules/campaign/domain/entities/campaign.entity'
import {
  PALETTE_KEYS,
  paletteTokensToCssVars,
  type PaletteKey
} from '@/modules/campaign/domain/palettes'

const image = (
  url: string | null,
  focusX: number,
  focusY: number,
  height: number
) => (url ? { url, focusX, focusY, height } : null)

/** Paleta fora do catálogo (dado antigo ou adulterado) cai no padrão: nunca devolve valor livre. */
const safePalette = (key: string): PaletteKey =>
  (PALETTE_KEYS as readonly string[]).includes(key)
    ? (key as PaletteKey)
    : 'padrao'

export const toPublicCampaign = (c: Campaign): PublicCampaignDto => ({
  slug: c.slug,
  name: c.name,
  headerMode: c.headerMode,
  heroSide: c.heroSide,
  title: c.title,
  subtitle: c.subtitle,
  buttonLabel: c.buttonLabel,
  desktopImage: image(
    c.desktopImageUrl,
    c.desktopFocusX,
    c.desktopFocusY,
    c.desktopHeight
  ),
  mobileImage: image(
    c.mobileImageUrl,
    c.mobileFocusX,
    c.mobileFocusY,
    c.mobileHeight
  ),
  home: {
    title: c.homeTitle,
    text: c.homeText,
    desktopImage: c.homeDesktopImageUrl,
    mobileImage: c.homeMobileImageUrl
  },
  theme: paletteTokensToCssVars(safePalette(c.palette)),
  endsAt: c.endsAt
})

@Injectable()
export class GetActiveCampaignUseCase {
  constructor(
    @Inject(CAMPAIGN_REPOSITORY) private readonly campaigns: CampaignRepository
  ) {}

  /** A campanha ativa agora (início inclusivo, fim exclusivo) ou `null`. */
  async execute(now: Date = new Date()): Promise<PublicCampaignDto | null> {
    const c = await this.campaigns.findActive(now)
    return c ? toPublicCampaign(c) : null
  }
}
