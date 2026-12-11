import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { UTC_NOW } from '@/shared/infra/persistence/typeorm/quality/utc-now'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import {
  SupplierQualityQueryRepository,
  SupplierQualityRow
} from '@/modules/quality/domain/repositories/supplier-quality.repository'
import { SUPPLIER_OVERDUE_DAYS } from '@/modules/quality/domain/services/supplier-overdue'

@Injectable()
export class SupplierQualityTypeOrmQueryRepository
  implements SupplierQualityQueryRepository
{
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Uma consulta só (sem N+1). O primeiro envio é o menor `sent_at` dos itens
   * da ocorrência. Fornecedor apagado (batches não tem FK) aparece como
   * "Fornecedor removido", com o supplier_id do lote. Atraso e demora saem do banco (`now()`); o custo é somado em
   * TS pela função `occurrenceCost`, para a tabela fechada existir num lugar só.
   */
  async findRows(): Promise<SupplierQualityRow[]> {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT b.supplier_id AS supplier_id,
              coalesce(s.name, 'Fornecedor removido') AS supplier_name,
              o.status, o.outcome, p.unit_cost, o.rebath_cost, o.refund_amount,
              (o.status = 'OPEN'
                 AND fs.first_sent_at IS NOT NULL
                 AND ${UTC_NOW} - fs.first_sent_at > $1::int * interval '1 day') AS overdue,
              CASE WHEN o.status = 'CLOSED'
                        AND fs.first_sent_at IS NOT NULL
                        AND o.closed_at IS NOT NULL
                   THEN extract(epoch FROM (o.closed_at - fs.first_sent_at)) / 86400
              END AS days_to_resolve
         FROM quality_occurrences o
         JOIN products p ON p.id = o.product_id
         JOIN batches b ON b.id = p.batch_id
         LEFT JOIN suppliers s ON s.id = b.supplier_id
         LEFT JOIN (
           SELECT occurrence_id, MIN(sent_at) AS first_sent_at
             FROM supplier_dispatch_items
            WHERE sent_at IS NOT NULL
            GROUP BY occurrence_id
         ) fs ON fs.occurrence_id = o.id
        WHERE o.status <> 'CANCELLED'`,
      [SUPPLIER_OVERDUE_DAYS]
    )
    return rows.map((r) => ({
      supplierId: r.supplier_id as UUID,
      supplierName: r.supplier_name as string,
      status: r.status as OccurrenceStatus,
      outcome: (r.outcome as QualityOutcome | null) ?? null,
      unitCost: Number(r.unit_cost),
      rebathCost: Number(r.rebath_cost),
      refundAmount: r.refund_amount === null ? null : Number(r.refund_amount),
      overdue: r.overdue === true,
      daysToResolve:
        r.days_to_resolve === null ? null : Number(r.days_to_resolve)
    }))
  }
}
