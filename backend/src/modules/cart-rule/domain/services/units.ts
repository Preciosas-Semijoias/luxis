import { splitAcrossUnits } from '@/modules/cart-rule/domain/services/allocate-discount'
import type { EvalLine } from '@/modules/cart-rule/domain/services/rule-evaluator'

/** Uma peça de uma linha, com o valor que ainda resta dela. */
export interface Unit {
  index: number
  unitCents: number
  remainingCents: number
}

/** Expande linhas em peças; o valor restante da linha é dividido entre as peças. */
export function expandUnits(lines: EvalLine[]): Unit[] {
  return lines.flatMap((l) =>
    splitAcrossUnits(l.remainingCents, l.quantity).map((remainingCents) => ({
      index: l.index,
      unitCents: l.unitCents,
      remainingCents
    }))
  )
}

/** Soma o desconto por peça em desconto por linha (só linhas > 0, ordem de índice). */
export function perLineFromUnits(
  units: Unit[],
  cents: number[]
): { index: number; cents: number }[] {
  const byLine = new Map<number, number>()
  units.forEach((u, k) => {
    if (cents[k] > 0) byLine.set(u.index, (byLine.get(u.index) ?? 0) + cents[k])
  })
  return [...byLine]
    .map(([index, c]) => ({ index, cents: c }))
    .sort((a, b) => a.index - b.index)
}
