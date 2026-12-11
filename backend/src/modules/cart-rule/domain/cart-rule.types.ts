import type { UUID } from 'crypto'

export enum CartRuleKind {
  ORDER_DISCOUNT = 'ORDER_DISCOUNT',
  BUY_X_GET_Y = 'BUY_X_GET_Y',
  BUNDLE = 'BUNDLE'
}

export interface CartRuleScope {
  models: UUID[]
  categories: UUID[]
  all: boolean
}

export interface OrderDiscountTier {
  by: 'ITEMS' | 'TOTAL'
  min: string
  value: string
}

export interface OrderDiscountParams {
  discountKind: 'PERCENT' | 'AMOUNT'
  value: string
  maxDiscount?: string
  tiers?: OrderDiscountTier[]
}

export interface BuyXGetYParams {
  buy: number
  get: number
  percentOff: string
}

export interface BundleParams {
  items: { productModelId: UUID; quantity: number }[]
  bundlePrice: string
}

export type CartRuleParams = OrderDiscountParams | BuyXGetYParams | BundleParams

/** Linha do carrinho para o motor. `unitCents` já é o preço por peça resolvido (2a). */
export interface EngineLine {
  index: number
  productModelId: UUID
  categoryId: UUID
  quantity: number
  unitCents: number
  promoted: boolean
}

/**
 * Regra como o motor a enxerga. `exhausted` chega calculado de fora (limite
 * total ou por cliente já atingido); o motor só traduz em dica de cupom.
 */
export interface EngineRule {
  id: UUID
  kind: CartRuleKind
  code: string | null
  startsAt: Date
  endsAt: Date
  endedAt: Date | null
  scope: CartRuleScope
  excludePromoted: boolean
  stackable: boolean
  priority: number
  createdAt: Date
  firstPurchaseOnly: boolean
  /** "300.00" */
  minOrderTotal: string | null
  minItems: number | null
  params: CartRuleParams
  exhausted?: boolean
}

export interface EngineContext {
  now: Date
  isFirstPurchase: boolean
  customerId: UUID | null
  couponCode: string | null
  /** Presença da chave = regra exclusiva dessas clientes (lista vazia = ninguém). */
  eligibleCustomerIds: Map<UUID, UUID[]>
  /**
   * Chamado quando a avaliação de uma regra lança (regra malformada). A regra
   * vale "sem desconto" e o resto do carrinho segue. Padrão: nada.
   */
  onRuleError?: (ruleId: UUID, error: unknown) => void
}

export interface RuleResult {
  ruleId: UUID
  discountCents: number
  /** Só linhas com desconto > 0; a soma é exatamente `discountCents`. */
  perLine: { index: number; cents: number }[]
  hint?: string
}

export type CartHintKind =
  | 'MISSING_TOTAL'
  | 'MISSING_ITEMS'
  | 'COUPON_UNKNOWN'
  | 'COUPON_NOT_STARTED'
  | 'COUPON_ENDED'
  | 'COUPON_EXHAUSTED'
  | 'COUPON_NOT_ELIGIBLE'
  | 'COUPON_NOT_FIRST_PURCHASE'

export interface CartHint {
  /** `null` só em COUPON_UNKNOWN (não há regra). */
  ruleId: UUID | null
  code?: string
  kind: CartHintKind
  missingCents?: number
  missingItems?: number
}

export interface CartEvaluation {
  applied: RuleResult[]
  totalDiscountCents: number
  hints: CartHint[]
}
