import { Injectable } from '@nestjs/common'
import type { PaletteDto } from '@/modules/campaign/application/dtos/campaign.dto'
import { PALETTE_KEYS, PALETTES } from '@/modules/campaign/domain/palettes'

@Injectable()
export class ListCampaignPalettesUseCase {
  /** Catálogo fechado, para as amostras e o previewer do admin. */
  execute(): PaletteDto[] {
    return PALETTE_KEYS.map((key) => ({
      key,
      label: PALETTES[key].label,
      tokens: { ...PALETTES[key].tokens }
    }))
  }
}
