import { UUID } from 'crypto'
import { DispatchStatus } from '@/modules/quality/domain/enums/dispatch-status.enum'
import { NormalizedResolution } from '@/modules/quality/domain/services/resolution-rules'

export interface NewDispatch {
  id: UUID
  supplierId: UUID
  notes: string | null
  createdBy: UUID
  /** Ocorrências já incluídas na criação (mesma transação; mesmas regras de addOccurrences). */
  occurrenceIds?: UUID[]
}

export interface DispatchListFilter {
  id?: UUID
  supplierId?: UUID
  status?: DispatchStatus
}

export interface DispatchRow {
  id: UUID
  supplierId: UUID
  supplierName: string
  status: DispatchStatus
  notes: string | null
  createdAt: Date
  sentAt: Date | null
  closedAt: Date | null
  itemCount: number
  returnedCount: number
  pendingCount: number
}

export interface DispatchItemRow {
  id: UUID
  dispatchId: UUID
  occurrenceId: UUID
  sentAt: Date | null
  returnedAt: Date | null
}

/**
 * Cada comando roda numa transação. Ordem de travas (todos): remessa, depois
 * ocorrências, depois peças (igual ao cancelamento de ocorrência), para não
 * haver deadlock entre cancelar, enviar e resolver. `sent_at`, `returned_at` e
 * `closed_at` usam o relógio do banco em UTC (`timezone('UTC', now())`, ver utc-now.ts).
 */
export interface SupplierDispatchRepository {
  /** 404 se o fornecedor não existe; com `occurrenceIds`, tudo ou nada. */
  create(input: NewDispatch): Promise<void>
  /**
   * Remessa precisa estar OPEN (409). Cada ocorrência: existe (404), está OPEN,
   * a peça está em QUARANTINE ou AT_SUPPLIER pendente (409), não consta em
   * remessa não encerrada (409) e é do fornecedor da remessa (422).
   */
  addOccurrences(dispatchId: UUID, occurrenceIds: UUID[]): Promise<void>
  /** Remessa OPEN (409) e não vazia (422): itens ganham sent_at, peças vão a AT_SUPPLIER. */
  send(dispatchId: UUID): Promise<void>
  /** Remessa SENT (409): fecha; ocorrências sem desfecho seguem OPEN/AT_SUPPLIER. */
  close(dispatchId: UUID): Promise<void>
  /** Remessa OPEN (409) e item ainda não enviado (404 se não está nela): tira o item; ocorrência e peça seguem como estavam. */
  removeOccurrence(dispatchId: UUID, occurrenceId: UUID): Promise<void>
  /** Remessa OPEN (409): apaga os itens não enviados e marca CANCELLED. */
  cancel(dispatchId: UUID): Promise<void>
  /** Confere um item da remessa SENT e fecha a ocorrência; devolve o id da ocorrência. */
  resolveItem(itemId: UUID, resolution: NormalizedResolution): Promise<UUID>
  list(filter: DispatchListFilter): Promise<DispatchRow[]>
  listItems(dispatchId: UUID): Promise<DispatchItemRow[]>
  findItem(itemId: UUID): Promise<DispatchItemRow | null>
}
