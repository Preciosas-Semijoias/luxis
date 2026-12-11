import { UUID } from 'crypto'
import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm'
import { DispatchStatus } from '@/modules/quality/domain/enums/dispatch-status.enum'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'

/** Remessa de peças a um único fornecedor. */
@Entity('supplier_dispatches')
@Index('IDX_supplier_dispatches_supplier_id', ['supplierId'])
export class SupplierDispatchTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @ForeignKey(() => SupplierTypeOrmEntity, {
    name: 'FK_supplier_dispatches_supplier',
    onDelete: 'RESTRICT'
  })
  @Column('uuid', { name: 'supplier_id' })
  supplierId: UUID

  @Column('enum', { name: 'status', enum: DispatchStatus })
  status: DispatchStatus

  @Column('varchar', { name: 'notes', nullable: true })
  notes: string | null

  @Column('uuid', { name: 'created_by' })
  createdBy: UUID

  @Column('timestamp', { name: 'created_at', default: () => 'now()' })
  createdAt: Date

  @Column('timestamp', { name: 'sent_at', nullable: true })
  sentAt: Date | null

  @Column('timestamp', { name: 'closed_at', nullable: true })
  closedAt: Date | null
}
