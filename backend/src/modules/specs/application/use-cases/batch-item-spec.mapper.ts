import { BatchItemSpecDto } from '@/modules/specs/application/dto/batch-item-spec.dto'
import { BatchItemSpecRow } from '@/modules/specs/domain/repositories/batch-item-spec.repository'
import { evaluateItemSpec } from '@/modules/specs/domain/services/evaluate-item-spec'

/**
 * Sem `conferredAt` (só pesou peça, ou nada registrado) o item não foi conferido:
 * a avaliação não usa dado nenhum e dá NOT_CONFERRED.
 */
export function toBatchItemSpecDto(row: BatchItemSpecRow): BatchItemSpecDto {
  const conferred = row.conferredAt !== null
  return {
    ...row,
    evaluation: evaluateItemSpec({
      agreedWeightG: row.agreedWeightG,
      agreedPlatingMilesimos: row.agreedPlatingMilesimos,
      agreedBaseMetal: row.agreedBaseMetal,
      tolerancePct: row.tolerancePct,
      effectiveAvgWeightG: conferred ? row.effectiveAvgWeightG : null,
      declaredPlatingMilesimos: conferred ? row.declaredPlatingMilesimos : null,
      declaredBaseMetal: conferred ? row.declaredBaseMetal : null
    })
  }
}
