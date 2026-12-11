import { CampaignStatus } from '@/modules/campaign/domain/campaign.types'

/** Janela `[startsAt, endsAt)`: início inclusivo, fim exclusivo. */
export function computeCampaignStatus(
  c: { startsAt: Date; endsAt: Date },
  now: Date
): CampaignStatus {
  if (now.getTime() >= c.endsAt.getTime()) return CampaignStatus.ENDED
  if (now.getTime() < c.startsAt.getTime()) return CampaignStatus.SCHEDULED
  return CampaignStatus.ACTIVE
}
