import { UUID } from 'crypto'
import { OpenBlocker } from '@/modules/quality/domain/services/open-blockers'

/** Peça contável de um item (lote × modelo) e, se houver, o motivo que impede abrir ocorrência. */
export interface ItemPieceRow {
  productId: UUID
  serialNumber: string
  blocker: OpenBlocker | null
}

export interface ItemPiecesQueryRepository {
  /**
   * Uma consulta só: as peças contáveis do item (sem as nascidas de troca; LOST
   * e SOLD incluídas) com o motivo de bloqueio calculado pelas mesmas guardas do
   * `open` da ocorrência de qualidade.
   */
  listItemPieces(batchId: UUID, modelId: UUID): Promise<ItemPieceRow[]>
}
