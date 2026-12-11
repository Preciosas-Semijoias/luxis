import { UUID } from 'crypto'
import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'
import { BatchTypeOrmEntity } from '@/shared/infra/persistence/typeorm/batch/batch.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'

/**
 * Conferência de um item de lote (par lote x modelo): cópia do combinado
 * vigente na primeira conferência e o que veio (peso médio, laudo).
 */
@Entity('batch_item_specs')
@Index('UQ_batch_item_specs_batch_model', ['batchId', 'modelId'], {
  unique: true
})
@Index('IDX_batch_item_specs_model_id', ['modelId'])
@Index('IDX_batch_item_specs_supplier_id', ['supplierId'])
export class BatchItemSpecTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @ForeignKey(() => BatchTypeOrmEntity, {
    name: 'FK_batch_item_specs_batch',
    onDelete: 'RESTRICT'
  })
  @Column('uuid', { name: 'batch_id' })
  batchId: UUID

  @ForeignKey(() => ProductModelTypeOrmEntity, {
    name: 'FK_batch_item_specs_model',
    onDelete: 'RESTRICT'
  })
  @Column('uuid', { name: 'model_id' })
  modelId: UUID

  @ForeignKey(() => SupplierTypeOrmEntity, {
    name: 'FK_batch_item_specs_supplier',
    onDelete: 'RESTRICT'
  })
  @Column('uuid', { name: 'supplier_id' })
  supplierId: UUID

  @Column('decimal', {
    name: 'agreed_weight_g',
    precision: 8,
    scale: 3,
    nullable: true
  })
  agreedWeightG: string | null

  @Column('decimal', {
    name: 'agreed_plating_milesimos',
    precision: 5,
    scale: 1,
    nullable: true
  })
  agreedPlatingMilesimos: string | null

  @Column('enum', {
    name: 'agreed_base_metal',
    enum: BaseMetal,
    enumName: 'base_metal_enum',
    nullable: true
  })
  agreedBaseMetal: BaseMetal | null

  @Column('decimal', {
    name: 'weight_tolerance_pct',
    precision: 5,
    scale: 2,
    default: 5
  })
  weightTolerancePct: string

  @Column('decimal', {
    name: 'measured_avg_weight_g',
    precision: 8,
    scale: 3,
    nullable: true
  })
  measuredAvgWeightG: string | null

  @Column('decimal', {
    name: 'declared_plating_milesimos',
    precision: 5,
    scale: 1,
    nullable: true
  })
  declaredPlatingMilesimos: string | null

  @Column('enum', {
    name: 'declared_base_metal',
    enum: BaseMetal,
    enumName: 'base_metal_enum',
    nullable: true
  })
  declaredBaseMetal: BaseMetal | null

  @Column('text', { name: 'report_ref', nullable: true })
  reportRef: string | null

  @Column('timestamp', { name: 'conferred_at', nullable: true })
  conferredAt: Date | null

  @Column('timestamp', { name: 'updated_at', default: () => 'now()' })
  updatedAt: Date
}
