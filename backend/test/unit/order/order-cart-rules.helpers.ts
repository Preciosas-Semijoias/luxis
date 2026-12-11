import { randomUUID, UUID } from 'crypto'
import {
  type BundleParams,
  type BuyXGetYParams,
  CartRuleKind,
  type CartRuleParams,
  type OrderDiscountParams
} from '@/modules/cart-rule/domain/cart-rule.types'
import type { ActiveCartRule } from '@/modules/cart-rule/domain/repositories/cart-rule.repository'

/** Regra de carrinho "como o repositório devolve", com padrões de teste. */
export function activeRule(
  kind: CartRuleKind,
  params: CartRuleParams,
  over: Partial<ActiveCartRule> = {}
): ActiveCartRule {
  return {
    id: randomUUID() as UUID,
    name: 'Regra',
    kind,
    code: null,
    startsAt: new Date('2026-06-01T00:00:00Z'),
    // vencida por tempo: vale para o pedido existente
    endsAt: new Date('2026-07-01T00:00:00Z'),
    endedAt: null,
    scope: { models: [], categories: [], all: true },
    excludePromoted: false,
    stackable: true,
    priority: 100,
    createdAt: new Date('2026-05-01T00:00:00Z'),
    firstPurchaseOnly: false,
    minOrderTotal: null,
    minItems: null,
    params,
    reserved: 0,
    usesConsumed: 0,
    maxUses: null,
    customerRedemptions: 0,
    perCustomerUses: null,
    exhausted: false,
    eligibleCustomerIds: null,
    ...over
  }
}

export const amountOff = (value: string): OrderDiscountParams => ({
  discountKind: 'AMOUNT',
  value
})
export const percentOff = (
  value: string,
  tiers?: OrderDiscountParams['tiers']
): OrderDiscountParams => ({ discountKind: 'PERCENT', value, tiers })
export const bxgy = (buy: number, get: number): BuyXGetYParams => ({
  buy,
  get,
  percentOff: '100.00'
})
export const bundleOf = (
  items: BundleParams['items'],
  bundlePrice: string
): BundleParams => ({ items, bundlePrice })
