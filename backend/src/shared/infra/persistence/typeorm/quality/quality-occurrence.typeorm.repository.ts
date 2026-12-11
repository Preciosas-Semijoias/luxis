import {
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { UUID } from 'crypto'
import { QueryFailedError, Repository } from 'typeorm'
import { UTC_NOW } from '@/shared/infra/persistence/typeorm/quality/utc-now'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import {
  NewOccurrence,
  OccurrenceListFilter,
  OccurrenceRow,
  QualityOccurrenceRepository
} from '@/modules/quality/domain/repositories/quality-occurrence.repository'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import {
  blockedOccurrenceError,
  openBlockerMessage
} from '@/modules/quality/domain/services/open-blockers'
import { findOpenBlockers } from '@/shared/infra/persistence/typeorm/quality/occurrence-open-blockers'
import { productStatusLabel } from '@/modules/product/domain/services/product-status-label'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'

const OPEN_PRODUCT_INDEX = 'UQ_quality_occurrences_open_product'

const isOpenProductViolation = (error: unknown): boolean => {
  if (!(error instanceof QueryFailedError)) return false
  const driver = error.driverError as
    | { code?: string; constraint?: string }
    | undefined
  return driver?.code === '23505' && driver?.constraint === OPEN_PRODUCT_INDEX
}

@Injectable()
export class QualityOccurrenceTypeOrmRepository
  implements QualityOccurrenceRepository
{
  constructor(
    @InjectRepository(QualityOccurrenceTypeOrmEntity)
    private readonly repository: Repository<QualityOccurrenceTypeOrmEntity>
  ) {}

  async open(input: NewOccurrence): Promise<void> {
    try {
      await this.repository.manager.transaction(async (manager) => {
        const products: { status: ProductStatus }[] = await manager.query(
          `SELECT status FROM products WHERE id = $1 FOR UPDATE`,
          [input.productId]
        )
        if (products.length === 0) {
          throw new NotFoundException('Peça não encontrada')
        }
        // FOR SHARE segura a linha do fornecedor até o fim da transação: apagar o
        // fornecedor em paralelo espera (e então vê a ocorrência e recusa).
        await manager.query(
          `SELECT s.id
             FROM products p
             JOIN batches b ON b.id = p.batch_id
             JOIN suppliers s ON s.id = b.supplier_id
            WHERE p.id = $1
              FOR SHARE OF s`,
          [input.productId]
        )
        // Mesmas guardas da abertura em lote (item fora do combinado): uma
        // consulta só devolve o primeiro motivo que impede a abertura.
        const found = (await findOpenBlockers(manager, [input.productId])).get(
          input.productId
        )
        if (found?.blocker) {
          throw blockedOccurrenceError(
            found.blocker,
            openBlockerMessage(found.blocker, found.status)
          )
        }
        if (input.returnId) {
          const returns: unknown[] = await manager.query(
            `SELECT 1 FROM returns WHERE id = $1`,
            [input.returnId]
          )
          if (returns.length === 0) {
            throw new NotFoundException('Devolução não encontrada')
          }
        }
        await manager.query(`UPDATE products SET status = $2 WHERE id = $1`, [
          input.productId,
          ProductStatus.QUARANTINE
        ])
        await manager.query(
          `INSERT INTO quality_occurrences
             (id, product_id, reason, reason_note, origin, return_id, status, opened_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            input.id,
            input.productId,
            input.reason,
            input.reasonNote,
            input.origin,
            input.returnId,
            OccurrenceStatus.OPEN,
            input.openedBy
          ]
        )
      })
    } catch (error) {
      if (isOpenProductViolation(error)) {
        // Corrida que o índice único pegou antes da consulta de bloqueios:
        // mesmo erro estruturado, para o lote (item fora do combinado) listar a peça em `skipped`.
        throw blockedOccurrenceError(
          'ALREADY_OPEN',
          openBlockerMessage('ALREADY_OPEN', ProductStatus.QUARANTINE)
        )
      }
      throw error
    }
  }

  async cancel(id: UUID): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const occurrences: { status: OccurrenceStatus; product_id: UUID }[] =
        await manager.query(
          `SELECT status, product_id FROM quality_occurrences WHERE id = $1 FOR UPDATE`,
          [id]
        )
      if (occurrences.length === 0) {
        throw new NotFoundException('Ocorrência não encontrada')
      }
      const { status, product_id: productId } = occurrences[0]
      if (status !== OccurrenceStatus.OPEN) {
        throw new ConflictException(
          'Só ocorrências abertas podem ser canceladas'
        )
      }
      const products: { status: ProductStatus }[] = await manager.query(
        `SELECT status FROM products WHERE id = $1 FOR UPDATE`,
        [productId]
      )
      if (products[0]?.status !== ProductStatus.QUARANTINE) {
        throw new ConflictException(
          `A peça já saiu da quarentena (está ${productStatusLabel(products[0]?.status)}); a ocorrência não pode ser cancelada`
        )
      }
      await manager.query(`UPDATE products SET status = $2 WHERE id = $1`, [
        productId,
        ProductStatus.IN_STOCK
      ])
      await manager.query(
        `DELETE FROM supplier_dispatch_items WHERE occurrence_id = $1 AND sent_at IS NULL`,
        [id]
      )
      await manager.query(
        `UPDATE quality_occurrences SET status = $2, closed_at = ${UTC_NOW} WHERE id = $1`,
        [id, OccurrenceStatus.CANCELLED]
      )
    })
  }

  async discard(id: UUID): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const occurrences: { status: OccurrenceStatus; product_id: UUID }[] =
        await manager.query(
          `SELECT status, product_id FROM quality_occurrences WHERE id = $1 FOR UPDATE`,
          [id]
        )
      if (occurrences.length === 0) {
        throw new NotFoundException('Ocorrência não encontrada')
      }
      const { status, product_id: productId } = occurrences[0]
      if (status !== OccurrenceStatus.OPEN) {
        throw new ConflictException(
          'Só ocorrências abertas podem virar perda direta'
        )
      }
      const products: { status: ProductStatus }[] = await manager.query(
        `SELECT status FROM products WHERE id = $1 FOR UPDATE`,
        [productId]
      )
      if (products[0]?.status !== ProductStatus.QUARANTINE) {
        throw new ConflictException(
          `A peça não está em quarentena (está ${productStatusLabel(products[0]?.status)}); a perda direta só vale antes do envio ao fornecedor`
        )
      }
      await manager.query(
        `DELETE FROM supplier_dispatch_items WHERE occurrence_id = $1 AND sent_at IS NULL`,
        [id]
      )
      await manager.query(`UPDATE products SET status = $2 WHERE id = $1`, [
        productId,
        ProductStatus.LOST
      ])
      await manager.query(
        `UPDATE quality_occurrences
            SET status = $2, outcome = $3, rebath_cost = 0, closed_at = ${UTC_NOW}
          WHERE id = $1`,
        [id, OccurrenceStatus.CLOSED, QualityOutcome.UNRESOLVED_LOSS]
      )
    })
  }

  async list(filter: OccurrenceListFilter): Promise<OccurrenceRow[]> {
    const where: string[] = []
    const params: unknown[] = []
    if (filter.id) {
      params.push(filter.id)
      where.push(`o.id = $${params.length}`)
    }
    if (filter.ids) {
      params.push(filter.ids)
      where.push(`o.id = ANY($${params.length}::uuid[])`)
    }
    if (filter.status) {
      params.push(filter.status)
      where.push(`o.status = $${params.length}`)
    }
    if (filter.supplierId) {
      params.push(filter.supplierId)
      where.push(`b.supplier_id = $${params.length}`)
    }
    const rows: Record<string, unknown>[] = await this.repository.manager.query(
      `SELECT o.id, o.product_id, p.serial_number, m.name AS model_name,
              b.supplier_id AS supplier_id,
              coalesce(s.name, 'Fornecedor removido') AS supplier_name,
              o.reason, o.reason_note, o.origin, o.status, o.outcome,
              o.rebath_cost, o.refund_amount, p.unit_cost,
              o.opened_at, o.closed_at,
              floor(extract(epoch FROM (coalesce(o.closed_at, ${UTC_NOW}) - fs.first_sent_at)) / 86400)::int AS days_at_supplier
         FROM quality_occurrences o
         JOIN products p ON p.id = o.product_id
         JOIN product_models m ON m.id = p.model_id
         JOIN batches b ON b.id = p.batch_id
         LEFT JOIN suppliers s ON s.id = b.supplier_id
         LEFT JOIN (
           SELECT occurrence_id, MIN(sent_at) AS first_sent_at
             FROM supplier_dispatch_items
            WHERE sent_at IS NOT NULL
            GROUP BY occurrence_id
         ) fs ON fs.occurrence_id = o.id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY o.opened_at DESC, o.id`,
      params
    )
    return rows.map((r) => ({
      id: r.id as UUID,
      productId: r.product_id as UUID,
      serialNumber: r.serial_number as string,
      modelName: r.model_name as string,
      supplierId: r.supplier_id as UUID,
      supplierName: r.supplier_name as string,
      reason: r.reason as OccurrenceRow['reason'],
      reasonNote: (r.reason_note as string | null) ?? null,
      origin: r.origin as OccurrenceRow['origin'],
      status: r.status as OccurrenceStatus,
      outcome: (r.outcome as OccurrenceRow['outcome']) ?? null,
      rebathCost: Number(r.rebath_cost),
      refundAmount: r.refund_amount === null ? null : Number(r.refund_amount),
      unitCost: Number(r.unit_cost),
      openedAt: r.opened_at as Date,
      closedAt: (r.closed_at as Date | null) ?? null,
      daysAtSupplier:
        r.days_at_supplier === null ? null : Number(r.days_at_supplier)
    }))
  }
}
