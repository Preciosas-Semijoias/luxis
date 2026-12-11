import type { BuyXGetYParams } from '@/modules/cart-rule/domain/cart-rule.types'
import { toCents } from '@/modules/cart-rule/domain/services/money'
import type { RuleEvaluator } from '@/modules/cart-rule/domain/services/rule-evaluator'
import {
  expandUnits,
  perLineFromUnits
} from '@/modules/cart-rule/domain/services/units'

function positiveInt(n: number, what: string): number {
  if (!Number.isSafeInteger(n) || n < 1)
    throw new RangeError(`${what} deve ser inteiro >= 1: ${n}`)
  return n
}

/**
 * Compre X leve Y. Regra de formação de grupos (determinística):
 * as peças elegíveis (cada linha expandida em peças) são ordenadas do valor
 * RESTANTE (após regras somáveis anteriores) MAIOR para o menor (empate: menor índice de linha primeiro) e cortadas em
 * grupos de `buy + get`. Em cada grupo completo, as `get` últimas (as mais
 * baratas do grupo) recebem `percentOff` (padrão 100) sobre o valor restante
 * da peça, com arredondamento para baixo. A sobra que não completa um grupo
 * não recebe desconto, mesmo sendo a mais barata do carrinho.
 *
 * Escolha de produto (não mudar sem decisão): aqui a cliente leva o melhor
 * agrupamento (grátis = as mais baratas de cada grupo); o combo, ao contrário,
 * consome as peças mais baratas de cada modelo e favorece a loja.
 */
export const evaluateBuyXGetY: RuleEvaluator = ({ rule, eligible }) => {
  const p = rule.params as BuyXGetYParams
  const buy = positiveInt(p.buy, 'buy')
  const get = positiveInt(p.get, 'get')
  const bps = toCents(p.percentOff ? p.percentOff : '100')
  if (bps > 10000)
    throw new RangeError(`percentOff acima de 100: ${p.percentOff}`)

  const units = expandUnits(eligible).sort(
    (a, b) => b.remainingCents - a.remainingCents || a.index - b.index
  )
  const size = buy + get
  const groups = Math.floor(units.length / size)
  const leftover = units.length % size

  const hints =
    leftover > 0
      ? [
          {
            ruleId: rule.id,
            kind: 'MISSING_ITEMS' as const,
            missingItems: size - leftover
          }
        ]
      : []
  if (groups === 0 || bps === 0) return { result: null, hints }

  const free: typeof units = []
  const cents: number[] = []
  for (let g = 0; g < groups; g++) {
    for (let k = g * size + buy; k < (g + 1) * size; k++) {
      const u = units[k]
      const scaled = u.remainingCents * bps
      free.push(u)
      cents.push((scaled - (scaled % 10000)) / 10000)
    }
  }
  const discount = cents.reduce((s, c) => s + c, 0)
  if (discount <= 0) return { result: null, hints }
  return {
    result: {
      ruleId: rule.id,
      discountCents: discount,
      perLine: perLineFromUnits(free, cents)
    },
    hints
  }
}
