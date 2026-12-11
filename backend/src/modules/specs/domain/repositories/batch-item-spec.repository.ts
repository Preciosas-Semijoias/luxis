import { UUID } from 'crypto'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'

export interface BatchItemSpecInput {
  agreedWeightG?: number | null
  agreedPlatingMilesimos?: number | null
  agreedBaseMetal?: BaseMetal | null
  weightTolerancePct?: number | null
  measuredAvgWeightG?: number | null
  declaredPlatingMilesimos?: number | null
  declaredBaseMetal?: BaseMetal | null
  reportRef?: string | null
}

/** Um item do lote (modelo) com o combinado vigente ou copiado e o que foi conferido. */
export interface BatchItemSpecRow {
  modelId: UUID
  modelName: string
  pieceCount: number
  agreedWeightG: number | null
  agreedPlatingMilesimos: number | null
  agreedBaseMetal: BaseMetal | null
  tolerancePct: number
  measuredAvgWeightG: number | null
  declaredPlatingMilesimos: number | null
  declaredBaseMetal: BaseMetal | null
  reportRef: string | null
  conferredAt: Date | null
  effectiveAvgWeightG: number | null
}

export interface BatchItemSpecRepository {
  /** Uma linha por modelo do lote, numa consulta agregada. 404 se o lote não existe. */
  listItems(batchId: UUID): Promise<BatchItemSpecRow[]>
  /**
   * Em transação: `INSERT ... ON CONFLICT (batch_id, model_id) DO UPDATE`. Na primeira
   * gravação copia o combinado vigente; depois só muda os campos informados.
   * 404 (lote/modelo), 422 (lote sem fornecedor existente ou modelo fora do lote).
   */
  upsertItem(
    batchId: UUID,
    modelId: UUID,
    input: BatchItemSpecInput
  ): Promise<BatchItemSpecRow>
  /** Grava (ou remove com null) o peso da peça; ao gravar, garante a cópia do combinado do item. 404 sem peça. */
  setProductMeasuredWeight(
    productId: UUID,
    measuredWeightG: number | null
  ): Promise<void>
}
