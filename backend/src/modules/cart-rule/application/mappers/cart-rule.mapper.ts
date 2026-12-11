import type {
  CartRuleDraftDto,
  CartRuleDto
} from '@/modules/cart-rule/application/dtos/cart-rule.dto'
import type { CartRuleParams } from '@/modules/cart-rule/domain/cart-rule.types'
import type { CartRuleView } from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'
import { computeCartRuleStatus } from '@/modules/cart-rule/domain/services/cart-rule-status'
import { remainingUnits } from '@/shared/infra/persistence/typeorm/usage-limit'

const params = (p: CartRuleParams) => p as unknown as Record<string, unknown>

export const toCartRuleDto = (v: CartRuleView, now: Date): CartRuleDto => ({
  id: v.id,
  name: v.name,
  kind: v.kind,
  code: v.code,
  status: computeCartRuleStatus(v, now),
  startsAt: v.startsAt,
  endsAt: v.endsAt,
  endedAt: v.endedAt,
  createdAt: v.createdAt,
  campaignId: v.campaignId,
  campaignName: v.campaignName,
  scope: v.scope,
  excludePromoted: v.excludePromoted,
  stackable: v.stackable,
  priority: v.priority,
  maxUses: v.maxUses,
  perCustomerUses: v.perCustomerUses,
  firstPurchaseOnly: v.firstPurchaseOnly,
  minOrderTotal: v.minOrderTotal,
  minItems: v.minItems,
  params: params(v.params),
  customerIds: v.customerIds,
  usage: {
    consumed: v.usesConsumed,
    reserved: v.reserved,
    remaining: remainingUnits(v.maxUses, v.usesConsumed, v.reserved),
    perCustomer: v.perCustomerUses
  }
})

export const toCartRuleDraft = (
  v: CartRuleView,
  name: string
): CartRuleDraftDto => ({
  name,
  kind: v.kind,
  code: null,
  startsAt: null,
  endsAt: null,
  scope: v.scope,
  excludePromoted: v.excludePromoted,
  stackable: v.stackable,
  priority: v.priority,
  maxUses: v.maxUses,
  perCustomerUses: v.perCustomerUses,
  firstPurchaseOnly: v.firstPurchaseOnly,
  minOrderTotal: v.minOrderTotal,
  minItems: v.minItems,
  params: params(v.params),
  customerIds: v.customerIds
})
