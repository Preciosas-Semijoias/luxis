import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { randomUUID, UUID } from 'crypto'
import { DataSource, EntityManager } from 'typeorm'
import {
  BatchItemSpecInput,
  BatchItemSpecRepository,
  BatchItemSpecRow
} from '@/modules/specs/domain/repositories/batch-item-spec.repository'
import {
  NOT_EXCHANGE_BORN,
  toItemRow
} from '@/shared/infra/persistence/typeorm/specs/item-spec-sql'
import { UTC_NOW } from '@/shared/infra/persistence/typeorm/quality/utc-now'

/**
 * Uma consulta agregada por lote (sem N+1). Sem registro do item, mostra o
 * combinado vigente só para leitura (a cópia nasce na primeira gravação).
 */
const ITEMS_SQL = `
  SELECT m.id AS model_id, m.name AS model_name,
         COUNT(p.id)::int AS piece_count,
         round(AVG(COALESCE(p.measured_weight_g, i.measured_avg_weight_g)), 3) AS effective_avg_weight_g,
         CASE WHEN i.id IS NULL THEN s.agreed_weight_g ELSE i.agreed_weight_g END AS agreed_weight_g,
         CASE WHEN i.id IS NULL THEN s.agreed_plating_milesimos ELSE i.agreed_plating_milesimos END AS agreed_plating_milesimos,
         CASE WHEN i.id IS NULL THEN s.agreed_base_metal ELSE i.agreed_base_metal END AS agreed_base_metal,
         CASE WHEN i.id IS NULL THEN COALESCE(s.weight_tolerance_pct, 5) ELSE i.weight_tolerance_pct END AS tolerance_pct,
         i.measured_avg_weight_g, i.declared_plating_milesimos, i.declared_base_metal,
         i.report_ref, i.conferred_at
    FROM products p
    JOIN batches b ON b.id = p.batch_id
    JOIN product_models m ON m.id = p.model_id
    LEFT JOIN batch_item_specs i ON i.batch_id = p.batch_id AND i.model_id = p.model_id
    LEFT JOIN model_supplier_specs s ON s.model_id = p.model_id AND s.supplier_id = b.supplier_id
   WHERE p.batch_id = $1 AND ($2::uuid IS NULL OR p.model_id = $2)
     AND ${NOT_EXCHANGE_BORN('p')}
   GROUP BY m.id, m.name, i.id, s.id
   ORDER BY m.name, m.id`

const ORPHAN_ITEMS_SQL = `
  SELECT i.model_id, m.name AS model_name, 0 AS piece_count,
         NULL AS effective_avg_weight_g,
         i.agreed_weight_g, i.agreed_plating_milesimos, i.agreed_base_metal,
         i.weight_tolerance_pct AS tolerance_pct,
         i.measured_avg_weight_g, i.declared_plating_milesimos, i.declared_base_metal,
         i.report_ref, i.conferred_at
    FROM batch_item_specs i
    JOIN product_models m ON m.id = i.model_id
   WHERE i.batch_id = $1
     AND NOT EXISTS (SELECT 1 FROM products p
                      WHERE p.batch_id = i.batch_id AND p.model_id = i.model_id
                        AND ${NOT_EXCHANGE_BORN('p')})`

@Injectable()
export class BatchItemSpecTypeOrmRepository implements BatchItemSpecRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async listItems(batchId: UUID): Promise<BatchItemSpecRow[]> {
    const batch: unknown[] = await this.dataSource.query(
      `SELECT 1 FROM batches WHERE id = $1`,
      [batchId]
    )
    if (batch.length === 0) throw new NotFoundException('Lote não encontrado.')
    const rows: Record<string, unknown>[] = await this.dataSource.query(
      ITEMS_SQL,
      [batchId, null]
    )
    // Item com registro (combinado copiado ou conferência) mas sem nenhuma peça
    // contável (só peças de troca, ou as peças saíram do lote): a consulta acima
    // parte das peças e o esconderia. Entra com contagem 0; a UI mostra
    // "sem peças contáveis". Os resumos por fornecedor/modelo continuam sem ele.
    const orphans: Record<string, unknown>[] = await this.dataSource.query(
      ORPHAN_ITEMS_SQL,
      [batchId]
    )
    return [...rows, ...orphans]
      .map(toItemRow)
      .sort(
        (a, b) =>
          a.modelName.localeCompare(b.modelName) ||
          a.modelId.localeCompare(b.modelId)
      )
  }

  async upsertItem(
    batchId: UUID,
    modelId: UUID,
    input: BatchItemSpecInput
  ): Promise<BatchItemSpecRow> {
    return await this.dataSource.transaction(async (manager) => {
      await this.lockBatchSupplier(manager, batchId)
      const countable: unknown[] = await manager.query(
        `SELECT 1 FROM products p
          WHERE p.batch_id = $1 AND p.model_id = $2 AND ${NOT_EXCHANGE_BORN('p')}
          LIMIT 1`,
        [batchId, modelId]
      )
      if (countable.length === 0) {
        const model: unknown[] = await manager.query(
          `SELECT 1 FROM product_models WHERE id = $1`,
          [modelId]
        )
        if (model.length === 0) {
          throw new NotFoundException('Modelo não encontrado.')
        }
        throw new UnprocessableEntityException(
          'Este modelo não tem peças contáveis neste lote (sem peça, ou só peças nascidas de troca).'
        )
      }
      await this.writeItem(manager, batchId, modelId, input, true)
      const rows: Record<string, unknown>[] = await manager.query(ITEMS_SQL, [
        batchId,
        modelId
      ])
      return toItemRow(rows[0])
    })
  }

  async setProductMeasuredWeight(
    productId: UUID,
    measuredWeightG: number | null
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const found: {
        model_id: UUID
        batch_id: UUID
        counts: boolean
        had_weight: boolean
      }[] = await manager.query(
        `SELECT model_id, batch_id, ${NOT_EXCHANGE_BORN('products')} AS counts,
                measured_weight_g IS NOT NULL AS had_weight
           FROM products WHERE id = $1 FOR UPDATE`,
        [productId]
      )
      if (found.length === 0)
        throw new NotFoundException('Peça não encontrada.')
      const { model_id: modelId, batch_id: batchId } = found[0]
      if (measuredWeightG !== null && found[0].counts) {
        // Pesar congela o combinado vigente do item (sem marcá-lo como conferido).
        await this.lockBatchSupplier(manager, batchId)
        await this.writeItem(manager, batchId, modelId, {}, false)
        // Trava a linha do item até o commit: uma remoção concorrente do último
        // peso espera e, depois do lock, enxerga esta peça pesada.
        if (!(await this.lockItemRow(manager, batchId, modelId))) {
          // A linha foi apagada por uma remoção concorrente: recria e trava de novo.
          await this.writeItem(manager, batchId, modelId, {}, false)
          await this.lockItemRow(manager, batchId, modelId)
        }
      }
      await manager.query(
        `UPDATE products SET measured_weight_g = $2 WHERE id = $1`,
        [productId, measuredWeightG]
      )
      if (measuredWeightG === null && found[0].had_weight) {
        await this.dropUntouchedItemRow(manager, batchId, modelId)
      }
    })
  }

  /** `SELECT ... FOR UPDATE` na linha do item; `false` se ela não existe. */
  private async lockItemRow(
    manager: EntityManager,
    batchId: UUID,
    modelId: UUID
  ): Promise<boolean> {
    const rows: unknown[] = await manager.query(
      `SELECT 1 FROM batch_item_specs WHERE batch_id = $1 AND model_id = $2 FOR UPDATE`,
      [batchId, modelId]
    )
    return rows.length > 0
  }

  /**
   * Última peça pesada saiu: apaga a linha só se ela ainda for idêntica ao que a
   * pesagem congela (combinado vigente do par modelo x fornecedor da cópia, ou
   * tudo nulo e tolerância 5 sem combinado) e nunca foi conferida. Edição manual
   * do combinado no item, ou qualquer dado de conferência, mantém a linha. O lock
   * vem antes e o DELETE é outro comando: a checagem de peças pesadas enxerga o
   * que uma transação concorrente acabou de gravar.
   */
  private async dropUntouchedItemRow(
    manager: EntityManager,
    batchId: UUID,
    modelId: UUID
  ): Promise<void> {
    if (!(await this.lockItemRow(manager, batchId, modelId))) return
    await manager.query(
      `DELETE FROM batch_item_specs i
        WHERE i.batch_id = $1 AND i.model_id = $2
          AND i.conferred_at IS NULL
          AND i.measured_avg_weight_g IS NULL
          AND i.declared_plating_milesimos IS NULL
          AND i.declared_base_metal IS NULL
          AND i.report_ref IS NULL
          AND EXISTS (
            SELECT 1 FROM (SELECT 1) one
              LEFT JOIN model_supplier_specs s
                ON s.model_id = i.model_id AND s.supplier_id = i.supplier_id
             WHERE i.agreed_weight_g IS NOT DISTINCT FROM s.agreed_weight_g
               AND i.agreed_plating_milesimos IS NOT DISTINCT FROM s.agreed_plating_milesimos
               AND i.agreed_base_metal IS NOT DISTINCT FROM s.agreed_base_metal
               AND i.weight_tolerance_pct = COALESCE(s.weight_tolerance_pct, 5))
          AND NOT EXISTS (SELECT 1 FROM products p
                           WHERE p.batch_id = i.batch_id AND p.model_id = i.model_id
                             AND p.measured_weight_g IS NOT NULL)`,
      [batchId, modelId]
    )
  }

  /** Trava lote e fornecedor (FOR SHARE: apagar um deles em paralelo espera). 404/422 em pt. */
  private async lockBatchSupplier(
    manager: EntityManager,
    batchId: UUID
  ): Promise<void> {
    const batch: { supplier_id: UUID | null }[] = await manager.query(
      `SELECT supplier_id FROM batches WHERE id = $1 FOR SHARE`,
      [batchId]
    )
    if (batch.length === 0) throw new NotFoundException('Lote não encontrado.')
    const supplier: unknown[] = batch[0].supplier_id
      ? await manager.query(`SELECT 1 FROM suppliers WHERE id = $1 FOR SHARE`, [
          batch[0].supplier_id
        ])
      : []
    if (supplier.length === 0) {
      throw new UnprocessableEntityException(
        'O fornecedor deste lote não existe; não há combinado para conferir.'
      )
    }
  }

  /**
   * `INSERT ... ON CONFLICT (batch_id, model_id)`. Na criação, cada campo vem do
   * que foi informado ou, se omitido, do combinado vigente (copiado uma vez).
   * No conflito, só os campos informados mudam; a cópia nunca é relida do cadastro.
   */
  private async writeItem(
    manager: EntityManager,
    batchId: UUID,
    modelId: UUID,
    input: BatchItemSpecInput,
    updateOnConflict: boolean
  ): Promise<void> {
    const has = (v: unknown): boolean => v !== undefined
    const tolerance =
      input.weightTolerancePct === null ? undefined : input.weightTolerancePct
    const conflict = updateOnConflict
      ? `DO UPDATE SET
           agreed_weight_g = CASE WHEN $5::boolean THEN EXCLUDED.agreed_weight_g ELSE batch_item_specs.agreed_weight_g END,
           agreed_plating_milesimos = CASE WHEN $7::boolean THEN EXCLUDED.agreed_plating_milesimos ELSE batch_item_specs.agreed_plating_milesimos END,
           agreed_base_metal = CASE WHEN $9::boolean THEN EXCLUDED.agreed_base_metal ELSE batch_item_specs.agreed_base_metal END,
           weight_tolerance_pct = CASE WHEN $11::boolean THEN EXCLUDED.weight_tolerance_pct ELSE batch_item_specs.weight_tolerance_pct END,
           measured_avg_weight_g = CASE WHEN $13::boolean THEN EXCLUDED.measured_avg_weight_g ELSE batch_item_specs.measured_avg_weight_g END,
           declared_plating_milesimos = CASE WHEN $15::boolean THEN EXCLUDED.declared_plating_milesimos ELSE batch_item_specs.declared_plating_milesimos END,
           declared_base_metal = CASE WHEN $17::boolean THEN EXCLUDED.declared_base_metal ELSE batch_item_specs.declared_base_metal END,
           report_ref = CASE WHEN $19::boolean THEN EXCLUDED.report_ref ELSE batch_item_specs.report_ref END,
           conferred_at = COALESCE(batch_item_specs.conferred_at,
             CASE WHEN $20::boolean THEN ${UTC_NOW} END),
           updated_at = ${UTC_NOW}`
      : 'DO NOTHING'
    await manager.query(
      `INSERT INTO batch_item_specs
         (id, batch_id, model_id, supplier_id, agreed_weight_g, agreed_plating_milesimos,
          agreed_base_metal, weight_tolerance_pct, measured_avg_weight_g,
          declared_plating_milesimos, declared_base_metal, report_ref,
          conferred_at, updated_at)
       SELECT $1::uuid, b.id, $3::uuid, b.supplier_id,
              CASE WHEN $5::boolean THEN $4::numeric ELSE s.agreed_weight_g END,
              CASE WHEN $7::boolean THEN $6::numeric ELSE s.agreed_plating_milesimos END,
              CASE WHEN $9::boolean THEN $8::base_metal_enum ELSE s.agreed_base_metal END,
              CASE WHEN $11::boolean THEN $10::numeric ELSE COALESCE(s.weight_tolerance_pct, 5) END,
              CASE WHEN $13::boolean THEN $12::numeric ELSE NULL END,
              CASE WHEN $15::boolean THEN $14::numeric ELSE NULL END,
              CASE WHEN $17::boolean THEN $16::base_metal_enum ELSE NULL END,
              CASE WHEN $19::boolean THEN $18::text ELSE NULL END,
              CASE WHEN $20::boolean THEN ${UTC_NOW} END, ${UTC_NOW}
         FROM batches b
         LEFT JOIN model_supplier_specs s
                ON s.model_id = $3::uuid AND s.supplier_id = b.supplier_id
        WHERE b.id = $2::uuid
       ON CONFLICT (batch_id, model_id) ${conflict}`,
      [
        randomUUID(),
        batchId,
        modelId,
        input.agreedWeightG ?? null,
        has(input.agreedWeightG),
        input.agreedPlatingMilesimos ?? null,
        has(input.agreedPlatingMilesimos),
        input.agreedBaseMetal ?? null,
        has(input.agreedBaseMetal),
        tolerance ?? null,
        has(tolerance),
        input.measuredAvgWeightG ?? null,
        has(input.measuredAvgWeightG),
        input.declaredPlatingMilesimos ?? null,
        has(input.declaredPlatingMilesimos),
        input.declaredBaseMetal ?? null,
        has(input.declaredBaseMetal),
        input.reportRef ?? null,
        has(input.reportRef),
        // Só dado de conferência marca o item como conferido (conferred_at).
        [
          input.measuredAvgWeightG,
          input.declaredPlatingMilesimos,
          input.declaredBaseMetal,
          input.reportRef
        ].some((v) => v !== undefined && v !== null)
      ]
    )
  }
}
