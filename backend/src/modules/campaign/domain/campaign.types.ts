import type { UUID } from 'crypto'

export enum HeaderMode {
  TEXT = 'TEXT',
  BANNER = 'BANNER',
  HERO = 'HERO'
}

export enum HeroSide {
  LEFT = 'LEFT',
  RIGHT = 'RIGHT'
}

/** Estado calculado (nunca gravado): depende só da janela e de `now`. Arquivada é outro eixo. */
export enum CampaignStatus {
  SCHEDULED = 'SCHEDULED',
  ACTIVE = 'ACTIVE',
  ENDED = 'ENDED'
}

/** Campos editáveis de uma campanha (tudo menos id, slug, arquivamento e autoria). */
export interface CampaignWrite {
  name: string
  startsAt: Date
  endsAt: Date
  palette: string
  headerMode: HeaderMode
  title: string | null
  subtitle: string | null
  buttonLabel: string | null
  heroSide: HeroSide | null
  desktopImageUrl: string | null
  desktopFocusX: number
  desktopFocusY: number
  mobileImageUrl: string | null
  mobileFocusX: number
  mobileFocusY: number
  /** Altura máxima da imagem do cabeçalho no site (px); a imagem aparece inteira dentro dela. */
  desktopHeight: number
  mobileHeight: number
  homeTitle: string | null
  homeText: string | null
  homeDesktopImageUrl: string | null
  homeMobileImageUrl: string | null
}

export type OfferKind = 'promotion' | 'cart-rule'

/** Oferta ligada a uma campanha, como o plano de janela a enxerga. */
export interface OfferRef {
  kind: OfferKind
  id: UUID
  name: string
  startsAt: Date
  endsAt: Date
  /** Encerrada à mão: nunca é reescrita nem reaberta. */
  endedAt: Date | null
}

export interface Window {
  startsAt: Date
  endsAt: Date
}
