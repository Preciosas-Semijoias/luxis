import type { UUID } from 'crypto'
import type { BundleParams } from '@/modules/cart-rule/domain/cart-rule.types'
import { allocateDiscount } from '@/modules/cart-rule/domain/services/allocate-discount'
import { toCents } from '@/modules/cart-rule/domain/services/money'
import type { RuleEvaluator } from '@/modules/cart-rule/domain/services/rule-evaluator'
import {
  expandUnits,
  perLineFromUnits,
  type Unit
} from '@/modules/cart-rule/domain/services/units'

/**
 * Combo. As quantidades exigidas são somadas por modelo ANTES de tudo (o mesmo
 * modelo repetido em `params.items` vale a soma: COLAR x1 + COLAR x1 = COLAR x2).
 * Conjuntos completos = mínimo, entre os modelos, de
 * floor(qtd no carrinho / qtd exigida). Cada modelo consome as `conjuntos x qtd`
 * peças MAIS BARATAS (empate: menor índice).
 *
 * Escolha de produto (não mudar sem decisão): o combo consome as peças mais
 * BARATAS de cada modelo, o que minimiza o desconto e favorece a loja; já o
 * compre X leve Y dá à cliente o melhor agrupamento (grátis = as mais baratas
 * de cada grupo formado do maior preço para o menor).
 *
 * Desconto = soma do preço dessas peças − conjuntos x `bundlePrice`; nunca
 * negativo e nunca acima do valor restante delas. É rateado entre as peças
 * usadas (cada peça entra uma só vez) na proporção do valor restante, resto de
 * centavos conforme `allocateDiscount`.
 */
export const evaluateBundle: RuleEvaluator = ({ rule, eligible }) => {
  const p = rule.params as BundleParams
  const bundlePrice = toCents(p.bundlePrice)
  if (p.items.length === 0) throw new RangeError('combo sem itens')
  const required = new Map<UUID, number>()
  for (const it of p.items) {
    if (!Number.isSafeInteger(it.quantity) || it.quantity < 1)
      throw new RangeError(`quantidade do combo inválida: ${it.quantity}`)
    required.set(
      it.productModelId,
      (required.get(it.productModelId) ?? 0) + it.quantity
    )
  }

  // expandUnits preserva a ordem das linhas; reagrupa por modelo
  const byModel = new Map<UUID, Unit[]>()
  const modelOfLine = new Map(eligible.map((l) => [l.index, l.productModelId]))
  for (const u of expandUnits(eligible)) {
    const m = modelOfLine.get(u.index) as UUID
    if (!byModel.has(m)) byModel.set(m, [])
    byModel.get(m)?.push(u)
  }

  const have = (m: UUID) => byModel.get(m)?.length ?? 0
  const sets = Math.min(
    ...[...required].map(([m, qty]) => Math.floor(have(m) / qty))
  )
  if (!Number.isFinite(sets) || sets < 1) {
    const missing = [...required].reduce(
      (s, [m, qty]) => s + Math.max(0, qty - have(m)),
      0
    )
    return {
      result: null,
      hints:
        missing > 0
          ? [{ ruleId: rule.id, kind: 'MISSING_ITEMS', missingItems: missing }]
          : []
    }
  }

  const used: Unit[] = []
  for (const [m, qty] of required)
    used.push(
      ...(byModel.get(m) as Unit[])
        .slice()
        .sort((a, b) => a.unitCents - b.unitCents || a.index - b.index)
        .slice(0, sets * qty)
    )
  const usedPrice = used.reduce((s, u) => s + u.unitCents, 0)
  const usedRemaining = used.reduce((s, u) => s + u.remainingCents, 0)
  const discount = Math.min(usedPrice - sets * bundlePrice, usedRemaining)
  if (discount <= 0) return { result: null, hints: [] }

  const shares = allocateDiscount(
    used.map((u) => u.remainingCents),
    discount
  )
  return {
    result: {
      ruleId: rule.id,
      discountCents: discount,
      perLine: perLineFromUnits(used, shares)
    },
    hints: []
  }
}
