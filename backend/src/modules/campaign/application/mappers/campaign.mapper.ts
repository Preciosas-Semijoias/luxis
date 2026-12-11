import type {
  CampaignDraftDto,
  CampaignDto
} from '@/modules/campaign/application/dtos/campaign.dto'
import type { Campaign } from '@/modules/campaign/domain/entities/campaign.entity'
import { computeCampaignStatus } from '@/modules/campaign/domain/services/campaign-status'

export const toCampaignDto = (c: Campaign, now: Date): CampaignDto => ({
  id: c.id,
  slug: c.slug,
  name: c.name,
  startsAt: c.startsAt,
  endsAt: c.endsAt,
  status: computeCampaignStatus(c, now),
  archived: c.archivedAt !== null,
  palette: c.palette,
  headerMode: c.headerMode,
  title: c.title,
  subtitle: c.subtitle,
  buttonLabel: c.buttonLabel,
  heroSide: c.heroSide,
  desktopImageUrl: c.desktopImageUrl,
  desktopFocusX: c.desktopFocusX,
  desktopFocusY: c.desktopFocusY,
  mobileImageUrl: c.mobileImageUrl,
  mobileFocusX: c.mobileFocusX,
  mobileFocusY: c.mobileFocusY,
  desktopHeight: c.desktopHeight,
  mobileHeight: c.mobileHeight,
  homeTitle: c.homeTitle,
  homeText: c.homeText,
  homeDesktopImageUrl: c.homeDesktopImageUrl,
  homeMobileImageUrl: c.homeMobileImageUrl,
  createdAt: c.createdAt
})

export const toCampaignDraft = (
  c: Campaign,
  name: string
): CampaignDraftDto => ({
  name,
  startsAt: null,
  endsAt: null,
  palette: c.palette,
  headerMode: c.headerMode,
  title: c.title,
  subtitle: c.subtitle,
  buttonLabel: c.buttonLabel,
  heroSide: c.heroSide,
  desktopImageUrl: c.desktopImageUrl,
  desktopFocusX: c.desktopFocusX,
  desktopFocusY: c.desktopFocusY,
  mobileImageUrl: c.mobileImageUrl,
  mobileFocusX: c.mobileFocusX,
  mobileFocusY: c.mobileFocusY,
  desktopHeight: c.desktopHeight,
  mobileHeight: c.mobileHeight,
  homeTitle: c.homeTitle,
  homeText: c.homeText,
  homeDesktopImageUrl: c.homeDesktopImageUrl,
  homeMobileImageUrl: c.homeMobileImageUrl
})
