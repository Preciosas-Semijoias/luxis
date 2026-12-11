import type { UUID } from 'crypto'
import type { CartHint } from '@/modules/cart-rule/domain/cart-rule.types'

export interface CartLine {
  productModelId: UUID
  quantity: number
}

/** `unitPrice` em string com duas casas (ex.: "160.00"). */
export interface QuotedLine extends CartLine {
  unitPrice: string
  /** Preço do modelo sem promoção. */
  basePrice: string
  promotionId: UUID | null
  promotionTargetId: UUID | null
}

export interface CheckoutQuote {
  lines: QuotedLine[]
  unavailable: UUID[]
}

export interface CartQuote {
  lines: (QuotedLine & { discountCents: number; lineTotal: string })[]
  unavailable: UUID[]
  applied: {
    ruleId: UUID
    code: string | null
    name: string
    discount: string
  }[]
  hints: CartHint[]
  /** Soma das linhas antes das regras. */
  subtotal: string
  /** Subtotal menos os descontos das regras. */
  total: string
}

export const PRICING_SERVICE = 'PricingService'
