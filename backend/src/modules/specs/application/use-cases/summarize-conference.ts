import { toBatchItemSpecDto } from '@/modules/specs/application/use-cases/batch-item-spec.mapper'
import { BatchItemSpecRow } from '@/modules/specs/domain/repositories/batch-item-spec.repository'

export interface ConferenceSummary {
  itemsConferred: number
  itemsOutOfSpec: number
  /** Média ponderada pelas peças contáveis dos desvios de peso dos itens conferidos. */
  avgWeightDeviationPct: number | null
  /**
   * Média ponderada do desvio em módulo: +5% e -5% não se anulam (o desvio
   * médio com sinal pode esconder dois itens ruins em lados opostos).
   */
  avgAbsWeightDeviationPct: number | null
  /** Média ponderada pelas peças contáveis do peso médio efetivo dos itens conferidos. */
  avgMeasuredWeightG: number | null
}

const round = (value: number, places: number): number => {
  const f = 10 ** places
  return Math.round(value * f) / f
}

/**
 * Resume os itens de um fornecedor. A regra de avaliação é a de
 * `evaluateItemSpec` (via `toBatchItemSpecDto`), nunca reescrita aqui; só
 * entram itens com resultado (dentro ou fora), e a média pondera pelas peças.
 */
export function summarizeConference(
  items: BatchItemSpecRow[]
): ConferenceSummary {
  let conferred = 0
  let out = 0
  let devSum = 0
  let absSum = 0
  let devWeight = 0
  let avgSum = 0
  let avgWeight = 0
  for (const row of items) {
    const { evaluation } = toBatchItemSpecDto(row)
    if (evaluation.status === 'NOT_CONFERRED') continue
    conferred += 1
    if (evaluation.status === 'OUT') out += 1
    if (evaluation.weightDeviationPct !== null) {
      devSum += evaluation.weightDeviationPct * row.pieceCount
      absSum += Math.abs(evaluation.weightDeviationPct) * row.pieceCount
      devWeight += row.pieceCount
    }
    if (row.effectiveAvgWeightG !== null) {
      avgSum += row.effectiveAvgWeightG * row.pieceCount
      avgWeight += row.pieceCount
    }
  }
  return {
    itemsConferred: conferred,
    itemsOutOfSpec: out,
    avgWeightDeviationPct: devWeight > 0 ? round(devSum / devWeight, 2) : null,
    avgAbsWeightDeviationPct:
      devWeight > 0 ? round(absSum / devWeight, 2) : null,
    avgMeasuredWeightG: avgWeight > 0 ? round(avgSum / avgWeight, 3) : null
  }
}
