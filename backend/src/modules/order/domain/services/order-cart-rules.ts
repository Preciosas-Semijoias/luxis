import type { UUID } from 'crypto'
import type {
  EngineLine,
  EngineRule
} from '@/modules/cart-rule/domain/cart-rule.types'
import type { ActiveCartRule } from '@/modules/cart-rule/domain/repositories/cart-rule.repository'
import { evaluateCart } from '@/modules/cart-rule/domain/services/cart-rule-engine'
import { effectivePerCustomerUses } from '@/modules/cart-rule/domain/services/cart-rule-limits'
import type { OrderAppliedRule } from '@/modules/order/domain/entities/order-applied-rule.entity'

/** Por que uma regra do pedido deixou de valer na confirmação. */
export type RuleLostKind =
  | 'CONDITION_NOT_MET'
  | 'LIMIT_EXHAUSTED'
  | 'CUSTOMER_LIMIT'
  | 'RULE_UNAVAILABLE'

export interface RuleLost {
  ruleId: UUID | null
  code: string | null
  name: string
  kind: RuleLostKind
}

/** Linha das peças que SAEM na venda (quantidade − retiradas), com o preço já decidido. */
export interface RuleLine {
  itemId: string
  productModelId: UUID
  categoryId: UUID
  units: number
  unitCents: number
  promoted: boolean
}

export interface AppliedRuleResult {
  rule: ActiveCartRule
  discountCents: number
}

export interface OrderRulesOutcome {
  applied: AppliedRuleResult[]
  lost: RuleLost[]
  /** Desconto total por item (centavos), só itens com desconto. */
  discountByItem: Map<string, number>
  totalDiscountCents: number
}

/**
 * Decide o limite de uma regra que o recálculo mantém: `null` = pode valer.
 * Na confirmação consome de verdade; na prévia só confere os contadores.
 */
export type LimitGate = (
  rule: ActiveCartRule,
  discountCents: number
) => Promise<RuleLostKind | null>

const FAR_PAST = new Date(0)
const FAR_FUTURE = new Date(8.64e15)

/** Regra do pedido para o motor: vale por cima da janela de tempo e do `exhausted`. */
function forOrder(rule: ActiveCartRule): EngineRule {
  return {
    ...rule,
    startsAt: FAR_PAST,
    endsAt: FAR_FUTURE,
    endedAt: null,
    exhausted: false
  }
}

/** Conferência dos contadores sem consumir (prévia): ignora reservas de outros pedidos. */
export const previewGate: LimitGate = async (rule) => {
  if (rule.maxUses !== null && rule.usesConsumed >= rule.maxUses)
    return 'LIMIT_EXHAUSTED'
  const perCustomer = effectivePerCustomerUses(rule)
  if (perCustomer !== null && rule.customerRedemptions >= perCustomer)
    return 'CUSTOMER_LIMIT'
  return null
}

/**
 * Recalcula as regras GRAVADAS no pedido sobre as peças que saem. A janela de
 * tempo e o encerramento manual não excluem regra do pedido (valem para o
 * pedido aberto); condições (mínimos, faixas, X leve Y, combo) são refeitas
 * sobre as peças restantes e a regra que deixa de fechar sai com
 * `CONDITION_NOT_MET`. Primeira compra e exclusividade seguem como no pedido
 * (valem as da hora do pedido, não se reavaliam: tirar a cliente da lista
 * depois do pedido não derruba o desconto). Toda regra aplicada passa por
 * `gate` (consumo e resgate, com ou sem limite); recusada, sai do cálculo e o
 * motor recalcula sem ela (a ordem e a combinação mudam), até estabilizar.
 */
export async function evaluateOrderRules(input: {
  lines: RuleLine[]
  stored: OrderAppliedRule[]
  rules: ActiveCartRule[]
  customerId: UUID
  gate: LimitGate
}): Promise<OrderRulesOutcome> {
  const byId = new Map(input.rules.map((r) => [r.id, r]))
  const lost: RuleLost[] = []
  const candidates: ActiveCartRule[] = []
  const seen = new Set<UUID>()
  for (const s of input.stored) {
    const rule = s.ruleId ? byId.get(s.ruleId) : undefined
    if (!rule) {
      lost.push({
        ruleId: s.ruleId,
        code: s.code,
        name: s.name,
        kind: 'RULE_UNAVAILABLE'
      })
    } else if (!seen.has(rule.id)) {
      seen.add(rule.id)
      candidates.push(rule)
    }
  }
  const coupon = candidates.find((r) => r.code !== null)?.code ?? null
  const engineLines: EngineLine[] = input.lines.map((l, index) => ({
    index,
    productModelId: l.productModelId,
    categoryId: l.categoryId,
    quantity: l.units,
    unitCents: l.unitCents,
    promoted: l.promoted
  }))
  // `gated`: regras que o limite já recusou ou que a conferência já liberou
  const refused = new Set<UUID>()
  const cleared = new Set<UUID>()
  const noDiscount = (): OrderRulesOutcome => ({
    applied: [],
    lost,
    discountByItem: new Map(),
    totalDiscountCents: 0
  })
  if (engineLines.length === 0) {
    for (const r of candidates)
      lost.push({
        ruleId: r.id,
        code: r.code,
        name: r.name,
        kind: 'CONDITION_NOT_MET'
      })
    return noDiscount()
  }

  for (;;) {
    const active = candidates.filter((r) => !refused.has(r.id))
    const ev =
      active.length === 0
        ? { applied: [], totalDiscountCents: 0 }
        : evaluateCart(engineLines, active.map(forOrder), {
            now: new Date(),
            // PROPOSITAL: `isFirstPurchase: true` é forçado na confirmação.
            // A condição "primeira compra" foi avaliada ao criar o pedido; a
            // confirmação estende esse resultado (a cliente não perde o
            // desconto porque outro pedido dela foi confirmado antes) e só
            // reavalia mínimos, faixas, X leve Y, combo e limites.
            isFirstPurchase: true,
            customerId: input.customerId,
            couponCode: coupon,
            // PROPOSITAL: sem lista de exclusivas; a elegibilidade valeu na
            // hora do pedido e não se reavalia aqui
            eligibleCustomerIds: new Map()
          })
    let refusedNow = false
    for (const res of ev.applied) {
      const rule = byId.get(res.ruleId) as ActiveCartRule
      if (cleared.has(rule.id)) continue
      const kind = await input.gate(rule, res.discountCents)
      if (kind === null) {
        cleared.add(rule.id)
        continue
      }
      refused.add(rule.id)
      lost.push({ ruleId: rule.id, code: rule.code, name: rule.name, kind })
      refusedNow = true
      break
    }
    if (refusedNow) continue

    const appliedIds = new Set(ev.applied.map((r) => r.ruleId))
    for (const r of active)
      if (!appliedIds.has(r.id))
        lost.push({
          ruleId: r.id,
          code: r.code,
          name: r.name,
          kind: 'CONDITION_NOT_MET'
        })
    const discountByItem = new Map<string, number>()
    for (const res of ev.applied)
      for (const pl of res.perLine) {
        const itemId = input.lines[pl.index].itemId
        discountByItem.set(itemId, (discountByItem.get(itemId) ?? 0) + pl.cents)
      }
    return {
      applied: ev.applied.map((res) => ({
        rule: byId.get(res.ruleId) as ActiveCartRule,
        discountCents: res.discountCents
      })),
      lost,
      discountByItem,
      totalDiscountCents: ev.totalDiscountCents
    }
  }
}
