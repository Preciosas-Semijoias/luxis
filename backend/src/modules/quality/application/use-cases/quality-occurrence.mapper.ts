import { QualityOccurrenceDto } from '@/modules/quality/application/dtos/quality-occurrence.dto'
import { OccurrenceRow } from '@/modules/quality/domain/repositories/quality-occurrence.repository'
import { occurrenceCost } from '@/modules/quality/domain/services/occurrence-cost'

export function toOccurrenceDto(row: OccurrenceRow): QualityOccurrenceDto {
  return {
    id: row.id,
    productId: row.productId,
    serialNumber: row.serialNumber,
    modelName: row.modelName,
    supplierId: row.supplierId,
    supplierName: row.supplierName,
    reason: row.reason,
    reasonNote: row.reasonNote,
    origin: row.origin,
    status: row.status,
    outcome: row.outcome,
    rebathCost: row.rebathCost,
    refundAmount: row.refundAmount,
    unitCost: row.unitCost,
    supplierCost: occurrenceCost(row),
    openedAt: row.openedAt,
    closedAt: row.closedAt,
    daysAtSupplier: row.daysAtSupplier
  }
}
