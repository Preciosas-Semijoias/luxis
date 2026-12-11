import { UUID } from 'crypto'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'

export interface NewOccurrence {
  id: UUID
  productId: UUID
  reason: QualityReason
  reasonNote: string | null
  origin: QualityOrigin
  returnId: UUID | null
  openedBy: UUID
}

export interface OccurrenceListFilter {
  id?: UUID
  ids?: UUID[]
  status?: OccurrenceStatus
  supplierId?: UUID
}

/** Linha da listagem: ocorrência + produto, modelo, lote e fornecedor. */
export interface OccurrenceRow {
  id: UUID
  productId: UUID
  serialNumber: string
  modelName: string
  supplierId: UUID
  supplierName: string
  reason: QualityReason
  reasonNote: string | null
  origin: QualityOrigin
  status: OccurrenceStatus
  outcome: QualityOutcome | null
  rebathCost: number
  refundAmount: number | null
  unitCost: number
  openedAt: Date
  closedAt: Date | null
  /**
   * Dias inteiros desde o menor `sent_at` entre os itens de remessa da
   * ocorrência (calculado no banco, na mesma base de tempo de `sent_at`);
   * null enquanto nenhum item foi enviado.
   */
  daysAtSupplier: number | null
}

export interface QualityOccurrenceRepository {
  /**
   * Numa só transação: trava a peça, exige `IN_STOCK`, muda para `QUARANTINE`
   * e cria a ocorrência `OPEN`. 404 se a peça (ou a devolução) não existe,
   * 409 se a peça não está em estoque ou já tem ocorrência aberta.
   */
  open(input: NewOccurrence): Promise<void>
  /**
   * Numa só transação: só ocorrência `OPEN` com peça em `QUARANTINE`; a peça
   * volta a `IN_STOCK` e a ocorrência vira `CANCELLED`.
   */
  cancel(id: UUID): Promise<void>
  /**
   * Perda direta, sem remessa: só OPEN com peça em QUARANTINE (409). Peça vai
   * a LOST, ocorrência fecha com UNRESOLVED_LOSS e sai de remessa ainda OPEN.
   */
  discard(id: UUID): Promise<void>
  list(filter: OccurrenceListFilter): Promise<OccurrenceRow[]>
}
