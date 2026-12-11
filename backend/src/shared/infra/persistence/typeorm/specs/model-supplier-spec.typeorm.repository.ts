import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { randomUUID, UUID } from 'crypto'
import { DataSource } from 'typeorm'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'
import {
  ModelSupplierSpecInput,
  ModelSupplierSpecRepository,
  ModelSupplierSpecRow
} from '@/modules/specs/domain/repositories/model-supplier-spec.repository'

const num = (v: unknown): number | null => (v === null ? null : Number(v))

const SELECT_ROW = `SELECT s.id, s.model_id, s.supplier_id, sup.name AS supplier_name,
       s.agreed_weight_g, s.agreed_plating_milesimos, s.agreed_base_metal,
       s.weight_tolerance_pct
  FROM model_supplier_specs s
  JOIN suppliers sup ON sup.id = s.supplier_id`

const toRow = (r: Record<string, unknown>): ModelSupplierSpecRow => ({
  id: r.id as UUID,
  modelId: r.model_id as UUID,
  supplierId: r.supplier_id as UUID,
  supplierName: r.supplier_name as string,
  agreedWeightG: num(r.agreed_weight_g),
  agreedPlatingMilesimos: num(r.agreed_plating_milesimos),
  agreedBaseMetal: r.agreed_base_metal as BaseMetal | null,
  weightTolerancePct: Number(r.weight_tolerance_pct)
})

@Injectable()
export class ModelSupplierSpecTypeOrmRepository
  implements ModelSupplierSpecRepository
{
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async list(modelId: UUID): Promise<ModelSupplierSpecRow[]> {
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      `${SELECT_ROW} WHERE s.model_id = $1 ORDER BY sup.name, s.id`,
      [modelId]
    )
    return rows.map(toRow)
  }

  async upsert(
    modelId: UUID,
    supplierId: UUID,
    input: ModelSupplierSpecInput
  ): Promise<ModelSupplierSpecRow> {
    return await this.dataSource.transaction(async (manager) => {
      const model: unknown[] = await manager.query(
        `SELECT 1 FROM product_models WHERE id = $1 FOR SHARE`,
        [modelId]
      )
      if (model.length === 0) {
        throw new NotFoundException('Modelo não encontrado.')
      }
      // FOR SHARE: apagar o fornecedor em paralelo espera esta gravação.
      const supplier: unknown[] = await manager.query(
        `SELECT 1 FROM suppliers WHERE id = $1 FOR SHARE`,
        [supplierId]
      )
      if (supplier.length === 0) {
        throw new NotFoundException('Fornecedor não encontrado.')
      }
      const has = (v: unknown): boolean => v !== undefined
      const [saved]: { id: UUID }[] = await manager.query(
        `INSERT INTO model_supplier_specs
           (id, model_id, supplier_id, agreed_weight_g, agreed_plating_milesimos,
            agreed_base_metal, weight_tolerance_pct)
         VALUES ($1, $2, $3, $4::numeric, $5::numeric, $6::base_metal_enum,
                 COALESCE($7::numeric, 5))
         ON CONFLICT (model_id, supplier_id) DO UPDATE SET
           agreed_weight_g = CASE WHEN $8::boolean
             THEN EXCLUDED.agreed_weight_g ELSE model_supplier_specs.agreed_weight_g END,
           agreed_plating_milesimos = CASE WHEN $9::boolean
             THEN EXCLUDED.agreed_plating_milesimos ELSE model_supplier_specs.agreed_plating_milesimos END,
           agreed_base_metal = CASE WHEN $10::boolean
             THEN EXCLUDED.agreed_base_metal ELSE model_supplier_specs.agreed_base_metal END,
           weight_tolerance_pct = COALESCE($7::numeric, model_supplier_specs.weight_tolerance_pct)
         RETURNING id`,
        [
          randomUUID(),
          modelId,
          supplierId,
          input.agreedWeightG ?? null,
          input.agreedPlatingMilesimos ?? null,
          input.agreedBaseMetal ?? null,
          input.weightTolerancePct ?? null,
          has(input.agreedWeightG),
          has(input.agreedPlatingMilesimos),
          has(input.agreedBaseMetal)
        ]
      )
      const rows: Record<string, unknown>[] = await manager.query(
        `${SELECT_ROW} WHERE s.id = $1`,
        [saved.id]
      )
      return toRow(rows[0])
    })
  }

  async remove(modelId: UUID, supplierId: UUID): Promise<void> {
    // TypeORM/pg devolve [linhas, afetadas] em DELETE ... RETURNING.
    const [deleted]: [unknown[], number] = await this.dataSource.query(
      `DELETE FROM model_supplier_specs WHERE model_id = $1 AND supplier_id = $2 RETURNING id`,
      [modelId, supplierId]
    )
    if (deleted.length === 0) {
      throw new NotFoundException(
        'Combinado não encontrado para este modelo e fornecedor.'
      )
    }
  }
}
