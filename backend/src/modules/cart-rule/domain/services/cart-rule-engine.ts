import type { UUID } from 'crypto'
import {
  type CartEvaluation,
  type CartHint,
  type CartHintKind,
  CartRuleKind,
  type EngineContext,
  type EngineLine,
  type EngineRule,
  type RuleResult
} from '@/modules/cart-rule/domain/cart-rule.types'
import { toCents } from '@/modules/cart-rule/domain/services/money'
import { evaluateBundle } from '@/modules/cart-rule/domain/services/bundle'
import { evaluateBuyXGetY } from '@/modules/cart-rule/domain/services/buy-x-get-y'
import { evaluateOrderDiscount } from '@/modules/cart-rule/domain/services/order-discount'
import type {
  Evaluation,
  EvalLine,
  RuleEvaluator
} from '@/modules/cart-rule/domain/services/rule-evaluator'

/**
 * Ponto de extensão: um avaliador por `kind`. Tipo sem avaliador devolve "sem resultado" (não quebra).
 */
const EVALUATORS: Partial<Record<CartRuleKind, RuleEvaluator>> = {
  [CartRuleKind.ORDER_DISCOUNT]: evaluateOrderDiscount,
  [CartRuleKind.BUY_X_GET_Y]: evaluateBuyXGetY,
  [CartRuleKind.BUNDLE]: evaluateBundle
}

const NONE: Evaluation = { result: null, hints: [] }

const normalizeCode = (c: string | null): string | null => {
  const n = c?.trim().toUpperCase() ?? ''
  return n === '' ? null : n
}

function byOrder(a: EngineRule, b: EngineRule): number {
  return (
    a.priority - b.priority ||
    a.createdAt.getTime() - b.createdAt.getTime() ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  )
}

type GateFailure = Extract<
  CartHintKind,
  | 'COUPON_NOT_STARTED'
  | 'COUPON_ENDED'
  | 'COUPON_EXHAUSTED'
  | 'COUPON_UNKNOWN'
  | 'COUPON_NOT_FIRST_PURCHASE'
>

/**
 * Por que a regra não pode valer agora (vigência, limite, cliente, primeira
 * compra). Regra exclusiva e cliente fora da lista: `COUPON_UNKNOWN`, antes de
 * qualquer outra checagem, para o código de uma campanha privada (ou agendada)
 * ser indistinguível de um código que não existe.
 */
function gate(rule: EngineRule, ctx: EngineContext): GateFailure | null {
  const t = ctx.now.getTime()
  const allowed = ctx.eligibleCustomerIds.get(rule.id)
  if (allowed && (ctx.customerId === null || !allowed.includes(ctx.customerId)))
    return 'COUPON_UNKNOWN'
  if (t < rule.startsAt.getTime()) return 'COUPON_NOT_STARTED'
  if (
    t >= rule.endsAt.getTime() ||
    (rule.endedAt !== null && t >= rule.endedAt.getTime())
  )
    return 'COUPON_ENDED'
  if (rule.exhausted) return 'COUPON_EXHAUSTED'
  if (rule.firstPurchaseOnly && !ctx.isFirstPurchase)
    return 'COUPON_NOT_FIRST_PURCHASE'
  return null
}

function inScope(line: EngineLine, rule: EngineRule): boolean {
  if (rule.excludePromoted && line.promoted) return false
  const s = rule.scope
  return (
    s.all ||
    s.models.includes(line.productModelId) ||
    s.categories.includes(line.categoryId)
  )
}

/**
 * Avalia uma regra sobre o valor restante das linhas. Condições comuns
 * (mínimo de valor e de peças) medem o valor ORIGINAL do escopo, para não
 * depender da ordem das outras regras.
 */
function evaluateRuleUnsafe(
  view: EvalLine[],
  rule: EngineRule,
  ctx: EngineContext
): Evaluation {
  const eligible = view.filter((l) => inScope(l, rule))
  if (eligible.length === 0) return NONE
  const subtotalCents = eligible.reduce(
    (s, l) => s + l.unitCents * l.quantity,
    0
  )
  const items = eligible.reduce((s, l) => s + l.quantity, 0)

  const hints: CartHint[] = []
  const withCode = (h: CartHint): CartHint =>
    rule.code ? { ...h, code: normalizeCode(rule.code) ?? undefined } : h
  if (rule.minOrderTotal !== null) {
    const min = toCents(rule.minOrderTotal)
    if (subtotalCents < min)
      hints.push(
        withCode({
          ruleId: rule.id,
          kind: 'MISSING_TOTAL',
          missingCents: min - subtotalCents
        })
      )
  }
  if (rule.minItems !== null && items < rule.minItems)
    hints.push(
      withCode({
        ruleId: rule.id,
        kind: 'MISSING_ITEMS',
        missingItems: rule.minItems - items
      })
    )
  if (hints.length > 0) return { result: null, hints }

  const evaluator = EVALUATORS[rule.kind]
  if (!evaluator) return NONE
  const out = evaluator({ rule, ctx, eligible, subtotalCents, items })
  return { result: out.result, hints: out.hints.map(withCode) }
}

/**
 * Regra malformada (params vazios/inválidos) nunca derruba o carrinho: vale
 * "sem desconto", o erro vai para `ctx.onRuleError` (uma vez por regra) e as
 * demais regras seguem normalmente.
 */
function evaluateRule(
  view: EvalLine[],
  rule: EngineRule,
  ctx: EngineContext,
  failed: Set<UUID>
): Evaluation {
  if (failed.has(rule.id)) return NONE
  try {
    return evaluateRuleUnsafe(view, rule, ctx)
  } catch (error) {
    failed.add(rule.id)
    try {
      ctx.onRuleError?.(rule.id, error)
    } catch {
      // o relato de erro não pode quebrar o carrinho
    }
    return NONE
  }
}

export function evaluateCart(
  lines: EngineLine[],
  rules: EngineRule[],
  ctx: EngineContext
): CartEvaluation {
  const hints: CartHint[] = []
  const coupon = normalizeCode(ctx.couponCode)

  // 1. quais regras entram: automáticas válidas + o cupom informado
  const candidates: EngineRule[] = []
  let couponRule: EngineRule | null = null
  let couponFound = false
  for (const rule of [...rules].sort(byOrder)) {
    if (rule.code !== null) {
      if (coupon === null || normalizeCode(rule.code) !== coupon || couponFound)
        continue
      couponFound = true
      const fail = gate(rule, ctx)
      if (fail) {
        hints.push({
          ruleId: fail === 'COUPON_UNKNOWN' ? null : rule.id,
          code: coupon,
          kind: fail
        })
        continue
      }
      couponRule = rule
    } else if (gate(rule, ctx)) {
      continue
    }
    candidates.push(rule)
  }
  if (coupon !== null && !couponFound)
    hints.push({ ruleId: null, code: coupon, kind: 'COUPON_UNKNOWN' })

  const failed = new Set<UUID>()
  const fresh = (): EvalLine[] =>
    lines.map((l) => ({ ...l, remainingCents: l.unitCents * l.quantity }))

  // 2. dicas e desconto isolado (sobre o valor original) de cada regra
  const standalone = new Map<EngineRule, RuleResult | null>()
  for (const rule of candidates) {
    const ev = evaluateRule(fresh(), rule, ctx, failed)
    hints.push(...ev.hints)
    standalone.set(rule, ev.result)
  }

  // 3. somáveis em sequência sobre o valor restante
  const view = fresh()
  const stacked: RuleResult[] = []
  for (const rule of candidates.filter((r) => r.stackable)) {
    const { result } = evaluateRule(view, rule, ctx, failed)
    if (!result) continue
    for (const p of result.perLine) {
      const l = view.find((x) => x.index === p.index)
      if (l) l.remainingCents -= p.cents
    }
    stacked.push(result)
  }
  const stackedTotal = stacked.reduce((s, r) => s + r.discountCents, 0)

  // 4. não somável: só vale se o desconto isolado supera tudo que as somáveis dão
  let best: RuleResult | null = null
  for (const rule of candidates.filter((r) => !r.stackable)) {
    const r = standalone.get(rule)
    if (r && (best === null || r.discountCents > best.discountCents)) best = r
  }
  const applied =
    best !== null && best.discountCents > stackedTotal ? [best] : stacked

  // o cupom passou pelo gate mas não deu desconto (fora do escopo, só peças
  // promovidas, não somável que perdeu, condição não atendida): nunca em silêncio
  // (com dica de falta de valor/peças do próprio cupom, a falta já explica: uma
  // mensagem só na cotação, no site e no 409)
  if (
    couponRule !== null &&
    !applied.some((r) => r.ruleId === couponRule.id) &&
    !hints.some(
      (h) =>
        h.ruleId === couponRule.id &&
        (h.kind === 'MISSING_TOTAL' || h.kind === 'MISSING_ITEMS')
    )
  )
    hints.push({
      ruleId: couponRule.id,
      code: coupon ?? undefined,
      kind: 'COUPON_NOT_ELIGIBLE'
    })

  return {
    applied,
    totalDiscountCents: applied.reduce((s, r) => s + r.discountCents, 0),
    hints
  }
}
