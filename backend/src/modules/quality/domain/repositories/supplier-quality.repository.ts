import { UUID } from 'crypto'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'

/** Uma ocorrência não cancelada, com o que o resumo por fornecedor precisa. */
export interface SupplierQualityRow {
  supplierId: UUID
  supplierName: string
  status: OccurrenceStatus
  outcome: QualityOutcome | null
  unitCost: number
  rebathCost: number
  refundAmount: number | null
  /** OPEN e primeiro envio há mais de SUPPLIER_OVERDUE_DAYS (relógio do banco). */
  overdue: boolean
  /** Dias entre o primeiro envio e o desfecho; null sem envio ou sem desfecho. */
  daysToResolve: number | null
}

export interface SupplierQualityQueryRepository {
  /** Todas as ocorrências não canceladas, numa única consulta. */
  findRows(): Promise<SupplierQualityRow[]>
}
