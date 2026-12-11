import type { CampaignWrite } from '@/modules/campaign/domain/campaign.types'
import type { MediaService } from '@/shared/infra/media/media.service'

type ImageFields = Pick<
  CampaignWrite,
  | 'desktopImageUrl'
  | 'mobileImageUrl'
  | 'homeDesktopImageUrl'
  | 'homeMobileImageUrl'
>

/** URLs de imagem preenchidas de uma campanha (cabeçalho e bloco da home). */
export function campaignImageUrls(c: ImageFields): string[] {
  return [
    c.desktopImageUrl,
    c.mobileImageUrl,
    c.homeDesktopImageUrl,
    c.homeMobileImageUrl
  ].filter((u): u is string => !!u)
}

/**
 * Toda imagem nova precisa ser `campaigns/<uuid>.<ext>` do nosso bucket (400).
 * Na edição, URL idêntica à já salva passa (pode ser legada).
 */
export function assertCampaignImages(
  media: Pick<MediaService, 'assertOwnUrl'>,
  next: ImageFields,
  saved?: ImageFields
): void {
  const keep = new Set(saved ? campaignImageUrls(saved) : [])
  for (const url of campaignImageUrls(next)) {
    if (!keep.has(url)) media.assertOwnUrl(url, 'campaigns')
  }
}

/** Imagens que a edição deixou de usar (candidatas a apagar do S3). */
export function replacedImageUrls(
  before: ImageFields,
  after: ImageFields
): string[] {
  const keep = new Set(campaignImageUrls(after))
  return campaignImageUrls(before).filter((u) => !keep.has(u))
}
