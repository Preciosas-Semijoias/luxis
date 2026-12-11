import type { UUID } from 'crypto'

export enum PromotionKind {
  FIXED_PRICE = 'FIXED_PRICE',
  PERCENT_OFF = 'PERCENT_OFF'
}

export interface PromotionCandidate {
  promotionId: UUID
  targetId: UUID
  kind: PromotionKind
  value: string
  startsAt: Date
  endsAt: Date
  createdAt: Date
  productModelId: UUID | null
  categoryId: UUID | null
  unitLimit: number | null
  unitsConsumed: number
  reserved: number
}

export interface PriceResolution {
  unitPrice: string
  basePrice: string
  promotionId: UUID | null
  targetId: UUID | null
  endsAt: Date | null
  remaining: number | null
}

/** Estado calculado (nunca gravado): depende de `now`, de `ended_at` e do consumo. */
export enum PromotionStatus {
  SCHEDULED = 'SCHEDULED',
  ACTIVE = 'ACTIVE',
  ENDED = 'ENDED',
  EXHAUSTED = 'EXHAUSTED'
}
