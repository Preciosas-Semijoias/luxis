import { UUID } from 'crypto'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'
import { BatchItemSpecRow } from '@/modules/specs/domain/repositories/batch-item-spec.repository'

/** Item de lote com conferência registrada (`conferred_at` não nulo), com o fornecedor da cópia. */
export interface ConferredItemRow {
  supplierId: UUID
  supplierName: string
  batchId: UUID
  item: BatchItemSpecRow
}

/** Fornecedor de um modelo (tem combinado cadastrado ou lote com o modelo). */
export interface ModelSupplierRow {
  supplierId: UUID
  supplierName: string
  agreedWeightG: number | null
  agreedPlatingMilesimos: number | null
  agreedBaseMetal: BaseMetal | null
  /** Ocorrências OUT_OF_SPEC não canceladas de peças do modelo em lotes do fornecedor. */
  outOfSpecOccurrences: number
}

export interface ItemConferenceQueryRepository {
  /** Itens conferidos de todos os fornecedores (ou só do modelo), numa consulta agregada. */
  findConferredItems(modelId?: UUID): Promise<ConferredItemRow[]>
  /** null se o modelo não existe. */
  findModelSuppliers(modelId: UUID): Promise<ModelSupplierRow[] | null>
}
