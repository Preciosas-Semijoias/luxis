import type {
  CartHint,
  OrderDiscountParams,
  OrderDiscountTier
} from '@/modules/cart-rule/domain/cart-rule.types'
import { allocateDiscount } from '@/modules/cart-rule/domain/services/allocate-discount'
import type { RuleEvaluator } from '@/modules/cart-rule/domain/services/rule-evaluator'
import { toCents } from '@/modules/cart-rule/domain/services/money'

function tierThreshold(t: OrderDiscountTier): number {
  if (t.by === 'TOTAL') return toCents(t.min)
  if (!/^\d+$/.test(t.min.trim()))
    throw new RangeError(`faixa por peças inválida: "${t.min}"`)
  return Number(t.min)
}

/** Desconto de pedido: percentual (com teto) ou em reais, com faixas opcionais. */
export const evaluateOrderDiscount: RuleEvaluator = ({
  rule,
  eligible,
  subtotalCents,
  items
}) => {
  const p = rule.params as OrderDiscountParams
  const hints: CartHint[] = []
  let value = p.value

  if (p.tiers && p.tiers.length > 0) {
    const tiers = p.tiers
      .map((t) => ({
        t,
        min: tierThreshold(t),
        have: t.by === 'TOTAL' ? subtotalCents : items
      }))
      .sort((a, b) => a.min - b.min)
    const reached = tiers.filter((x) => x.have >= x.min)
    const next = tiers.find((x) => x.have < x.min)
    if (next) {
      const miss = next.min - next.have
      hints.push(
        next.t.by === 'TOTAL'
          ? { ruleId: rule.id, kind: 'MISSING_TOTAL', missingCents: miss }
          : { ruleId: rule.id, kind: 'MISSING_ITEMS', missingItems: miss }
      )
    }
    if (reached.length === 0) return { result: null, hints }
    // vale a maior faixa atingida (valor mais alto de limiar)
    value = reached[reached.length - 1].t.value
  }

  const remaining = eligible.map((l) => l.remainingCents)
  const base = remaining.reduce((s, c) => s + c, 0)

  let discount: number
  if (p.discountKind === 'PERCENT') {
    // centésimos de ponto percentual: "33.33" -> 3333; arredonda para baixo
    const scaled = base * toCents(value)
    discount = (scaled - (scaled % 10000)) / 10000
    if (p.maxDiscount != null)
      discount = Math.min(discount, toCents(p.maxDiscount))
  } else {
    discount = toCents(value)
  }
  discount = Math.min(discount, base)
  if (discount <= 0) return { result: null, hints }

  const shares = allocateDiscount(remaining, discount)
  const perLine = eligible
    .map((l, k) => ({ index: l.index, cents: shares[k] }))
    .filter((x) => x.cents > 0)
  return {
    result: { ruleId: rule.id, discountCents: discount, perLine },
    hints
  }
}
