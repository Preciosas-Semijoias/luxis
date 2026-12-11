import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'
import {
  ConferredItemRow,
  ItemConferenceQueryRepository,
  ModelSupplierRow
} from '@/modules/specs/domain/repositories/item-conference.repository'
import {
  NOT_EXCHANGE_BORN,
  num,
  toItemRow
} from '@/shared/infra/persistence/typeorm/specs/item-spec-sql'

@Injectable()
export class ItemConferenceTypeOrmQueryRepository
  implements ItemConferenceQueryRepository
{
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Itens conferidos com contagem e peso médio efetivo (peso da peça, senão o
   * padrão do item). O fornecedor é o da cópia (`batch_item_specs.supplier_id`,
   * FK RESTRICT: sempre existe). Combinado = a cópia do lote. Item sem peças
   * contáveis (só peças de troca) fica de fora do resumo (o detalhe do lote o mostra, com contagem 0).
   */
  async findConferredItems(modelId?: UUID): Promise<ConferredItemRow[]> {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT i.supplier_id, su.name AS supplier_name, i.batch_id,
              m.id AS model_id, m.name AS model_name,
              COUNT(p.id)::int AS piece_count,
              round(AVG(COALESCE(p.measured_weight_g, i.measured_avg_weight_g)), 3) AS effective_avg_weight_g,
              i.agreed_weight_g, i.agreed_plating_milesimos, i.agreed_base_metal,
              i.weight_tolerance_pct AS tolerance_pct,
              i.measured_avg_weight_g, i.declared_plating_milesimos,
              i.declared_base_metal, i.report_ref, i.conferred_at
         FROM batch_item_specs i
         JOIN suppliers su ON su.id = i.supplier_id
         JOIN product_models m ON m.id = i.model_id
         LEFT JOIN products p
                ON p.batch_id = i.batch_id AND p.model_id = i.model_id
               AND ${NOT_EXCHANGE_BORN('p')}
        WHERE i.conferred_at IS NOT NULL
          AND ($1::uuid IS NULL OR i.model_id = $1)
        GROUP BY i.id, su.id, m.id
       HAVING COUNT(p.id) > 0
        ORDER BY su.name, i.batch_id`,
      [modelId ?? null]
    )
    return rows.map((r) => ({
      supplierId: r.supplier_id as UUID,
      supplierName: r.supplier_name as string,
      batchId: r.batch_id as UUID,
      item: toItemRow(r)
    }))
  }

  async findModelSuppliers(modelId: UUID): Promise<ModelSupplierRow[] | null> {
    const model: unknown[] = await this.dataSource.query(
      `SELECT 1 FROM product_models WHERE id = $1`,
      [modelId]
    )
    if (model.length === 0) return null
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT su.id AS supplier_id, su.name AS supplier_name,
              s.agreed_weight_g, s.agreed_plating_milesimos, s.agreed_base_metal,
              (SELECT COUNT(*)::int
                 FROM quality_occurrences o
                 JOIN products p ON p.id = o.product_id
                 JOIN batches b ON b.id = p.batch_id
                WHERE p.model_id = $1 AND b.supplier_id = su.id
                  AND o.reason = 'OUT_OF_SPEC' AND o.status <> 'CANCELLED') AS out_of_spec_occurrences
         FROM suppliers su
         LEFT JOIN model_supplier_specs s ON s.supplier_id = su.id AND s.model_id = $1
        WHERE s.id IS NOT NULL
           OR EXISTS (SELECT 1 FROM products p JOIN batches b ON b.id = p.batch_id
                       WHERE p.model_id = $1 AND b.supplier_id = su.id)
        ORDER BY su.name, su.id`,
      [modelId]
    )
    return rows.map((r) => ({
      supplierId: r.supplier_id as UUID,
      supplierName: r.supplier_name as string,
      agreedWeightG: num(r.agreed_weight_g),
      agreedPlatingMilesimos: num(r.agreed_plating_milesimos),
      agreedBaseMetal: (r.agreed_base_metal as BaseMetal | null) ?? null,
      outOfSpecOccurrences: Number(r.out_of_spec_occurrences)
    }))
  }
}
