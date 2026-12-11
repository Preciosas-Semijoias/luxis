import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { randomUUID, UUID } from 'crypto'
import { EntityManager, Repository } from 'typeorm'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { productStatusLabel } from '@/modules/product/domain/services/product-status-label'
import { SerialNumber } from '@/modules/product/domain/value-objects/serial-number.vo'
import { DispatchStatus } from '@/modules/quality/domain/enums/dispatch-status.enum'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { UTC_NOW } from '@/shared/infra/persistence/typeorm/quality/utc-now'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import {
  DispatchItemRow,
  DispatchListFilter,
  DispatchRow,
  NewDispatch,
  SupplierDispatchRepository
} from '@/modules/quality/domain/repositories/supplier-dispatch.repository'
import {
  NormalizedResolution,
  normalizeResolution
} from '@/modules/quality/domain/services/resolution-rules'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'

const SERIAL_PATTERN = /^([0-9]{4}[A-Z]-[A-Z]{2}-[A-Z]{2,4})-([0-9]{3})$/

interface PieceRow {
  id: UUID
  status: ProductStatus
  supplier_id: UUID
  unit_cost: string
  sale_price: string
  serial_number: string
  model_id: UUID
  batch_id: UUID
}

@Injectable()
export class SupplierDispatchTypeOrmRepository
  implements SupplierDispatchRepository
{
  constructor(
    @InjectRepository(SupplierDispatchTypeOrmEntity)
    private readonly repository: Repository<SupplierDispatchTypeOrmEntity>
  ) {}

  async create(input: NewDispatch): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      // FOR SHARE: apagar o fornecedor em paralelo espera; se ele sumiu, 404
      // (e não uma violação de FK vazando como 500).
      const suppliers: unknown[] = await manager.query(
        `SELECT 1 FROM suppliers WHERE id = $1 FOR SHARE`,
        [input.supplierId]
      )
      if (suppliers.length === 0) {
        throw new NotFoundException('Fornecedor não encontrado')
      }
      await manager.query(
        `INSERT INTO supplier_dispatches (id, supplier_id, status, notes, created_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          input.id,
          input.supplierId,
          DispatchStatus.OPEN,
          input.notes,
          input.createdBy
        ]
      )
      if (input.occurrenceIds?.length) {
        const dispatch = await this.lockDispatch(manager, input.id)
        await this.addInTransaction(manager, dispatch, input.occurrenceIds)
      }
    })
  }

  async addOccurrences(dispatchId: UUID, occurrenceIds: UUID[]): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const dispatch = await this.lockDispatch(manager, dispatchId)
      await this.addInTransaction(manager, dispatch, occurrenceIds)
    })
  }

  /** Regras de inclusão com a remessa já travada (usada por create e addOccurrences). */
  private async addInTransaction(
    manager: EntityManager,
    dispatch: { id: UUID; status: DispatchStatus; supplier_id: UUID },
    occurrenceIds: UUID[]
  ): Promise<void> {
    const ids = [...new Set(occurrenceIds)].sort()
    const dispatchId = dispatch.id
    if (dispatch.status !== DispatchStatus.OPEN) {
      throw new ConflictException(
        'Só remessas abertas (ainda não enviadas) recebem ocorrências'
      )
    }
    const occurrences: {
      id: UUID
      status: OccurrenceStatus
      product_id: UUID
    }[] = await manager.query(
      `SELECT id, status, product_id FROM quality_occurrences
          WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [ids]
    )
    if (occurrences.length !== ids.length) {
      throw new NotFoundException('Ocorrência não encontrada')
    }
    const notOpen = occurrences.find((o) => o.status !== OccurrenceStatus.OPEN)
    if (notOpen) {
      throw new ConflictException(
        'Só ocorrências abertas podem entrar numa remessa'
      )
    }
    const pieces = await this.lockPieces(
      manager,
      occurrences.map((o) => o.product_id)
    )
    const pieceById = new Map(pieces.map((p) => [p.id, p]))
    for (const o of occurrences) {
      const piece = pieceById.get(o.product_id)
      if (
        piece?.status !== ProductStatus.QUARANTINE &&
        piece?.status !== ProductStatus.AT_SUPPLIER
      ) {
        throw new ConflictException(
          `A peça precisa estar em quarentena ou no fornecedor; esta peça está ${productStatusLabel(piece?.status ?? '')}.`
        )
      }
    }
    const busy: { occurrence_id: UUID }[] = await manager.query(
      `SELECT i.occurrence_id
           FROM supplier_dispatch_items i
           JOIN supplier_dispatches d ON d.id = i.dispatch_id
          WHERE i.occurrence_id = ANY($1::uuid[]) AND d.status NOT IN ($2, $3)`,
      [ids, DispatchStatus.CLOSED, DispatchStatus.CANCELLED]
    )
    if (busy.length > 0) {
      throw new ConflictException(
        'A ocorrência já está numa remessa não encerrada'
      )
    }
    if (pieces.some((p) => p.supplier_id !== dispatch.supplier_id)) {
      throw new UnprocessableEntityException(
        'Todas as peças da remessa precisam ser do fornecedor da remessa'
      )
    }
    for (const id of ids) {
      await manager.query(
        `INSERT INTO supplier_dispatch_items (id, dispatch_id, occurrence_id)
           VALUES ($1, $2, $3)`,
        [randomUUID(), dispatchId, id]
      )
    }
  }

  async send(dispatchId: UUID): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const dispatch = await this.lockDispatch(manager, dispatchId)
      if (dispatch.status !== DispatchStatus.OPEN) {
        throw new ConflictException('Só remessas abertas podem ser enviadas')
      }
      const items: { occurrence_id: UUID }[] = await manager.query(
        `SELECT occurrence_id FROM supplier_dispatch_items WHERE dispatch_id = $1`,
        [dispatchId]
      )
      if (items.length === 0) {
        throw new UnprocessableEntityException(
          'Uma remessa vazia não pode ser enviada'
        )
      }
      const occurrences: {
        id: UUID
        status: OccurrenceStatus
        product_id: UUID
      }[] = await manager.query(
        `SELECT id, status, product_id FROM quality_occurrences
          WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
        [items.map((i) => i.occurrence_id).sort()]
      )
      if (occurrences.some((o) => o.status !== OccurrenceStatus.OPEN)) {
        throw new ConflictException(
          'Há ocorrência da remessa que não está mais aberta'
        )
      }
      const pieces = await this.lockPieces(
        manager,
        occurrences.map((o) => o.product_id)
      )
      if (
        pieces.some(
          (p) =>
            p.status !== ProductStatus.QUARANTINE &&
            p.status !== ProductStatus.AT_SUPPLIER
        )
      ) {
        throw new ConflictException(
          'Há peça da remessa que não está em quarentena nem pendente no fornecedor'
        )
      }
      await manager.query(
        `UPDATE products SET status = $2 WHERE id = ANY($1::uuid[])`,
        [pieces.map((p) => p.id), ProductStatus.AT_SUPPLIER]
      )
      await manager.query(
        `UPDATE supplier_dispatch_items SET sent_at = ${UTC_NOW} WHERE dispatch_id = $1`,
        [dispatchId]
      )
      await manager.query(
        `UPDATE supplier_dispatches SET status = $2, sent_at = ${UTC_NOW} WHERE id = $1`,
        [dispatchId, DispatchStatus.SENT]
      )
    })
  }

  async close(dispatchId: UUID): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const dispatch = await this.lockDispatch(manager, dispatchId)
      if (dispatch.status !== DispatchStatus.SENT) {
        throw new ConflictException('Só remessas enviadas podem ser fechadas')
      }
      await manager.query(
        `UPDATE supplier_dispatches SET status = $2, closed_at = ${UTC_NOW} WHERE id = $1`,
        [dispatchId, DispatchStatus.CLOSED]
      )
    })
  }

  async removeOccurrence(dispatchId: UUID, occurrenceId: UUID): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const dispatch = await this.lockDispatch(manager, dispatchId)
      if (dispatch.status !== DispatchStatus.OPEN) {
        throw new ConflictException(
          'Só remessas abertas (ainda não enviadas) podem perder itens'
        )
      }
      // ordem global: remessa, ocorrência, peça (aqui só até a ocorrência)
      await manager.query(
        `SELECT id FROM quality_occurrences WHERE id = $1 FOR UPDATE`,
        [occurrenceId]
      )
      const removable: { id: UUID }[] = await manager.query(
        `SELECT id FROM supplier_dispatch_items
          WHERE dispatch_id = $1 AND occurrence_id = $2 AND sent_at IS NULL
            FOR UPDATE`,
        [dispatchId, occurrenceId]
      )
      if (removable.length === 0) {
        throw new NotFoundException(
          'A ocorrência não está (ou já foi enviada) nesta remessa'
        )
      }
      await manager.query(`DELETE FROM supplier_dispatch_items WHERE id = $1`, [
        removable[0].id
      ])
    })
  }

  async cancel(dispatchId: UUID): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const dispatch = await this.lockDispatch(manager, dispatchId)
      if (dispatch.status !== DispatchStatus.OPEN) {
        throw new ConflictException(
          'Só remessas abertas (ainda não enviadas) podem ser canceladas'
        )
      }
      const items: { occurrence_id: UUID }[] = await manager.query(
        `SELECT occurrence_id FROM supplier_dispatch_items WHERE dispatch_id = $1`,
        [dispatchId]
      )
      if (items.length > 0) {
        await manager.query(
          `SELECT id FROM quality_occurrences
            WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
          [items.map((i) => i.occurrence_id).sort()]
        )
      }
      await manager.query(
        `DELETE FROM supplier_dispatch_items WHERE dispatch_id = $1 AND sent_at IS NULL`,
        [dispatchId]
      )
      await manager.query(
        `UPDATE supplier_dispatches SET status = $2, closed_at = ${UTC_NOW} WHERE id = $1`,
        [dispatchId, DispatchStatus.CANCELLED]
      )
    })
  }

  async resolveItem(
    itemId: UUID,
    resolution: NormalizedResolution
  ): Promise<UUID> {
    const item = await this.findItem(itemId)
    if (!item) throw new NotFoundException('Item da remessa não encontrado')
    return await this.repository.manager.transaction(async (manager) => {
      const dispatch = await this.lockDispatch(manager, item.dispatchId)
      if (dispatch.status !== DispatchStatus.SENT) {
        throw new ConflictException(
          'Só itens de remessas enviadas (e ainda não fechadas) podem ser conferidos'
        )
      }
      const occurrences: {
        id: UUID
        status: OccurrenceStatus
        product_id: UUID
      }[] = await manager.query(
        `SELECT id, status, product_id FROM quality_occurrences WHERE id = $1 FOR UPDATE`,
        [item.occurrenceId]
      )
      const occurrence = occurrences[0]
      if (!occurrence) {
        throw new NotFoundException('Ocorrência do item não encontrada')
      }
      if (occurrence.status !== OccurrenceStatus.OPEN) {
        throw new ConflictException('Esta ocorrência já foi resolvida')
      }
      const locked: { returned_at: Date | null; sent_at: Date | null }[] =
        await manager.query(
          `SELECT returned_at, sent_at FROM supplier_dispatch_items WHERE id = $1 FOR UPDATE`,
          [itemId]
        )
      if (!locked[0]) {
        throw new NotFoundException('Item da remessa não encontrado')
      }
      if (locked[0].returned_at) {
        throw new ConflictException('Este item já foi conferido')
      }
      if (!locked[0].sent_at) {
        throw new ConflictException(
          'Este item ainda não foi enviado ao fornecedor; envie a remessa antes de conferir'
        )
      }
      const [piece] = await this.lockPieces(manager, [occurrence.product_id])
      if (piece?.status !== ProductStatus.AT_SUPPLIER) {
        throw new ConflictException(
          `A peça não está no fornecedor; esta peça está ${productStatusLabel(piece?.status ?? '')}.`
        )
      }
      const normalized = normalizeResolution(
        resolution,
        Number(piece.unit_cost)
      )
      const finalStatus =
        normalized.outcome === QualityOutcome.REBATHED
          ? ProductStatus.IN_STOCK
          : ProductStatus.LOST
      await manager.query(`UPDATE products SET status = $2 WHERE id = $1`, [
        piece.id,
        finalStatus
      ])
      let exchangeProductId: UUID | null = null
      if (normalized.outcome === QualityOutcome.EXCHANGED) {
        exchangeProductId = randomUUID() as UUID
        const serial = await this.nextExchangeSerial(
          manager,
          piece.serial_number
        )
        await manager.query(
          `INSERT INTO products (id, serial_number, model_id, batch_id, unit_cost, sale_price, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            exchangeProductId,
            serial,
            piece.model_id,
            piece.batch_id,
            piece.unit_cost,
            piece.sale_price,
            ProductStatus.IN_STOCK
          ]
        )
      }
      await manager.query(
        `UPDATE quality_occurrences
            SET status = $2, outcome = $3, rebath_cost = $4, refund_amount = $5,
                exchange_product_id = $6, closed_at = ${UTC_NOW}
          WHERE id = $1`,
        [
          occurrence.id,
          OccurrenceStatus.CLOSED,
          normalized.outcome,
          normalized.rebathCost,
          normalized.refundAmount,
          exchangeProductId
        ]
      )
      // O item conferido e também os itens antigos da MESMA ocorrência em
      // remessas já fechadas (a peça voltou numa remessa de reenvio): nenhum
      // deles segue "pendente" depois que a ocorrência foi resolvida.
      await manager.query(
        `UPDATE supplier_dispatch_items SET returned_at = ${UTC_NOW}
          WHERE occurrence_id = $1 AND sent_at IS NOT NULL AND returned_at IS NULL`,
        [occurrence.id]
      )
      return occurrence.id
    })
  }

  async list(filter: DispatchListFilter): Promise<DispatchRow[]> {
    const where: string[] = []
    const params: unknown[] = []
    if (filter.id) {
      params.push(filter.id)
      where.push(`d.id = $${params.length}`)
    }
    if (filter.supplierId) {
      params.push(filter.supplierId)
      where.push(`d.supplier_id = $${params.length}`)
    }
    if (filter.status) {
      params.push(filter.status)
      where.push(`d.status = $${params.length}`)
    }
    const rows: Record<string, unknown>[] = await this.repository.manager.query(
      `SELECT d.id, d.supplier_id, s.name AS supplier_name, d.status, d.notes,
              d.created_at, d.sent_at, d.closed_at,
              count(i.id)::int AS item_count,
              count(i.returned_at)::int AS returned_count
         FROM supplier_dispatches d
         JOIN suppliers s ON s.id = d.supplier_id
         LEFT JOIN supplier_dispatch_items i ON i.dispatch_id = d.id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        GROUP BY d.id, s.name
        ORDER BY d.created_at DESC, d.id`,
      params
    )
    return rows.map((r) => ({
      id: r.id as UUID,
      supplierId: r.supplier_id as UUID,
      supplierName: r.supplier_name as string,
      status: r.status as DispatchStatus,
      notes: (r.notes as string | null) ?? null,
      createdAt: r.created_at as Date,
      sentAt: (r.sent_at as Date | null) ?? null,
      closedAt: (r.closed_at as Date | null) ?? null,
      itemCount: Number(r.item_count),
      returnedCount: Number(r.returned_count),
      pendingCount: Number(r.item_count) - Number(r.returned_count)
    }))
  }

  async listItems(dispatchId: UUID): Promise<DispatchItemRow[]> {
    const rows: Record<string, unknown>[] = await this.repository.manager.query(
      `SELECT id, dispatch_id, occurrence_id, sent_at, returned_at
         FROM supplier_dispatch_items WHERE dispatch_id = $1
        ORDER BY id`,
      [dispatchId]
    )
    return rows.map(toItemRow)
  }

  async findItem(itemId: UUID): Promise<DispatchItemRow | null> {
    const rows: Record<string, unknown>[] = await this.repository.manager.query(
      `SELECT id, dispatch_id, occurrence_id, sent_at, returned_at
         FROM supplier_dispatch_items WHERE id = $1`,
      [itemId]
    )
    return rows.length ? toItemRow(rows[0]) : null
  }

  private async lockDispatch(
    manager: EntityManager,
    id: UUID
  ): Promise<{ id: UUID; status: DispatchStatus; supplier_id: UUID }> {
    const rows: { id: UUID; status: DispatchStatus; supplier_id: UUID }[] =
      await manager.query(
        `SELECT id, status, supplier_id FROM supplier_dispatches WHERE id = $1 FOR UPDATE`,
        [id]
      )
    if (rows.length === 0) {
      throw new NotFoundException('Remessa não encontrada')
    }
    return rows[0]
  }

  /** Trava as peças em ordem de id (depois das ocorrências) e traz o fornecedor do lote. */
  private async lockPieces(
    manager: EntityManager,
    productIds: UUID[]
  ): Promise<PieceRow[]> {
    return await manager.query(
      `SELECT p.id, p.status, b.supplier_id, p.unit_cost, p.sale_price,
              p.serial_number, p.model_id, p.batch_id
         FROM products p
         JOIN batches b ON b.id = p.batch_id
        WHERE p.id = ANY($1::uuid[])
        ORDER BY p.id
          FOR UPDATE OF p`,
      [[...new Set(productIds)]]
    )
  }

  /**
   * Número de série da peça de troca: mesmo prefixo da original
   * (mês/ano+lote-categoria-modelo) com o próximo sequencial livre. Serializado
   * por prefixo com trava consultiva da transação. Série original fora do
   * padrão do `SerialNumber` (o VO valida ao ler) recusa a troca com 422: nunca
   * se grava série que o VO recusa.
   */
  private async nextExchangeSerial(
    manager: EntityManager,
    original: string
  ): Promise<string> {
    const match = SERIAL_PATTERN.exec(original)
    if (!match || !SerialNumber.isValid(original)) {
      throw new UnprocessableEntityException(
        `A série da peça original (${original}) não segue o padrão MMYYL-CC-MOD-NNN; não dá para gerar a série da peça de troca. Resolva esta peça com outro desfecho.`
      )
    }
    const prefix = match[1]
    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `serial:${prefix}`
    ])
    const rows: { serial_number: string }[] = await manager.query(
      `SELECT serial_number FROM products WHERE starts_with(serial_number, $1)`,
      [`${prefix}-`]
    )
    let max = 0
    for (const r of rows) {
      const m = SERIAL_PATTERN.exec(r.serial_number)
      if (m && m[1] === prefix) max = Math.max(max, Number(m[2]))
    }
    if (max >= 999) {
      throw new ConflictException(
        'Acabaram os números de série livres deste lote/modelo'
      )
    }
    const next = `${prefix}-${String(max + 1).padStart(3, '0')}`
    if (!SerialNumber.isValid(next)) {
      throw new UnprocessableEntityException(
        `Série gerada inválida para a peça de troca: ${next}`
      )
    }
    return next
  }
}

function toItemRow(r: Record<string, unknown>): DispatchItemRow {
  return {
    id: r.id as UUID,
    dispatchId: r.dispatch_id as UUID,
    occurrenceId: r.occurrence_id as UUID,
    sentAt: (r.sent_at as Date | null) ?? null,
    returnedAt: (r.returned_at as Date | null) ?? null
  }
}
