import { UUID } from 'crypto'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'
import { BatchItemSpecRow } from '@/modules/specs/domain/repositories/batch-item-spec.repository'

/**
 * Peça nascida de troca com o fornecedor (referenciada por alguma ocorrência):
 * não entra na contagem nem no peso médio. LOST e SOLD contam.
 */
export const NOT_EXCHANGE_BORN = (alias: string): string =>
  `NOT EXISTS (SELECT 1 FROM quality_occurrences qx WHERE qx.exchange_product_id = ${alias}.id)`

export const num = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v)

export const toItemRow = (r: Record<string, unknown>): BatchItemSpecRow => ({
  modelId: r.model_id as UUID,
  modelName: r.model_name as string,
  pieceCount: Number(r.piece_count),
  agreedWeightG: num(r.agreed_weight_g),
  agreedPlatingMilesimos: num(r.agreed_plating_milesimos),
  agreedBaseMetal: r.agreed_base_metal as BaseMetal | null,
  tolerancePct: Number(r.tolerance_pct),
  measuredAvgWeightG: num(r.measured_avg_weight_g),
  declaredPlatingMilesimos: num(r.declared_plating_milesimos),
  declaredBaseMetal: r.declared_base_metal as BaseMetal | null,
  reportRef: r.report_ref as string | null,
  conferredAt: (r.conferred_at as Date | null) ?? null,
  effectiveAvgWeightG: num(r.effective_avg_weight_g)
})
