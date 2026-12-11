import { UUID } from 'crypto'
import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'
import { ProductTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product/product.typeorm.entity'
import { ReturnTypeOrmEntity } from '@/shared/infra/persistence/typeorm/return/return.typeorm.entity'

/**
 * Problema de qualidade de uma peça e o desfecho dele. No máximo uma
 * ocorrência OPEN por peça (índice único parcial).
 */
@Entity('quality_occurrences')
@Index('IDX_quality_occurrences_exchange_product_id', ['exchangeProductId'], {
  where: '"exchange_product_id" IS NOT NULL'
})
@Index('IDX_quality_occurrences_product_id', ['productId'])
@Index('IDX_quality_occurrences_status', ['status'])
@Index('UQ_quality_occurrences_open_product', ['productId'], {
  unique: true,
  where: `"status" = 'OPEN'`
})
export class QualityOccurrenceTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @ForeignKey(() => ProductTypeOrmEntity, {
    name: 'FK_quality_occurrences_product',
    onDelete: 'RESTRICT'
  })
  @Column('uuid', { name: 'product_id' })
  productId: UUID

  @Column('enum', { name: 'reason', enum: QualityReason })
  reason: QualityReason

  @Column('varchar', { name: 'reason_note', nullable: true })
  reasonNote: string | null

  @Column('enum', { name: 'origin', enum: QualityOrigin })
  origin: QualityOrigin

  @ForeignKey(() => ReturnTypeOrmEntity, {
    name: 'FK_quality_occurrences_return',
    onDelete: 'SET NULL'
  })
  @Column('uuid', { name: 'return_id', nullable: true })
  returnId: UUID | null

  @Column('enum', { name: 'status', enum: OccurrenceStatus })
  status: OccurrenceStatus

  @Column('enum', { name: 'outcome', enum: QualityOutcome, nullable: true })
  outcome: QualityOutcome | null

  @Column('decimal', {
    name: 'rebath_cost',
    precision: 10,
    scale: 2,
    default: 0
  })
  rebathCost: string

  @Column('decimal', {
    name: 'refund_amount',
    precision: 10,
    scale: 2,
    nullable: true
  })
  refundAmount: string | null

  @ForeignKey(() => ProductTypeOrmEntity, {
    name: 'FK_quality_occurrences_exchange_product',
    onDelete: 'SET NULL'
  })
  @Column('uuid', { name: 'exchange_product_id', nullable: true })
  exchangeProductId: UUID | null

  @Column('uuid', { name: 'opened_by' })
  openedBy: UUID

  @Column('timestamp', { name: 'opened_at', default: () => 'now()' })
  openedAt: Date

  @Column('timestamp', { name: 'closed_at', nullable: true })
  closedAt: Date | null
}
