import { UUID } from 'crypto'
import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm'
import { QualityOccurrenceTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/quality-occurrence.typeorm.entity'
import { SupplierDispatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/quality/supplier-dispatch.typeorm.entity'

/** Peça (via ocorrência) dentro de uma remessa, com o envio e a volta. */
@Entity('supplier_dispatch_items')
@Index(
  'UQ_supplier_dispatch_items_dispatch_occurrence',
  ['dispatchId', 'occurrenceId'],
  { unique: true }
)
@Index('IDX_supplier_dispatch_items_occurrence_id', ['occurrenceId'])
export class SupplierDispatchItemTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @ForeignKey(() => SupplierDispatchTypeOrmEntity, {
    name: 'FK_supplier_dispatch_items_dispatch',
    onDelete: 'CASCADE'
  })
  @Column('uuid', { name: 'dispatch_id' })
  dispatchId: UUID

  @ForeignKey(() => QualityOccurrenceTypeOrmEntity, {
    name: 'FK_supplier_dispatch_items_occurrence',
    onDelete: 'RESTRICT'
  })
  @Column('uuid', { name: 'occurrence_id' })
  occurrenceId: UUID

  @Column('timestamp', { name: 'sent_at', nullable: true })
  sentAt: Date | null

  @Column('timestamp', { name: 'returned_at', nullable: true })
  returnedAt: Date | null
}
