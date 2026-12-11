import { UUID } from 'crypto'
import type { CampaignWrite } from '@/modules/campaign/domain/campaign.types'

/** Campanha sazonal: janela `[startsAt, endsAt)`, paleta fechada e cabeçalho do site. */
export class Campaign implements CampaignWrite {
  constructor(
    public readonly id: UUID,
    public readonly slug: string,
    public readonly name: string,
    public readonly startsAt: Date,
    public readonly endsAt: Date,
    public readonly palette: string,
    public readonly headerMode: CampaignWrite['headerMode'],
    public readonly title: string | null,
    public readonly subtitle: string | null,
    public readonly buttonLabel: string | null,
    public readonly heroSide: CampaignWrite['heroSide'],
    public readonly desktopImageUrl: string | null,
    public readonly desktopFocusX: number,
    public readonly desktopFocusY: number,
    public readonly mobileImageUrl: string | null,
    public readonly mobileFocusX: number,
    public readonly mobileFocusY: number,
    public readonly desktopHeight: number,
    public readonly mobileHeight: number,
    public readonly homeTitle: string | null,
    public readonly homeText: string | null,
    public readonly homeDesktopImageUrl: string | null,
    public readonly homeMobileImageUrl: string | null,
    public readonly archivedAt: Date | null,
    public readonly createdBy: UUID,
    public readonly createdAt: Date
  ) {}
}
