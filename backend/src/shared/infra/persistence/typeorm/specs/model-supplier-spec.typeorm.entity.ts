import { UUID } from 'crypto'
import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { SupplierTypeOrmEntity } from '@/shared/infra/persistence/typeorm/supplier/supplier.typeorm.entity'

/** Combinado com um fornecedor para um modelo (peso por peça, milésimos, metal-base). */
@Entity('model_supplier_specs')
@Index('UQ_model_supplier_specs_model_supplier', ['modelId', 'supplierId'], {
  unique: true
})
@Index('IDX_model_supplier_specs_supplier_id', ['supplierId'])
export class ModelSupplierSpecTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @ForeignKey(() => ProductModelTypeOrmEntity, {
    name: 'FK_model_supplier_specs_model',
    onDelete: 'RESTRICT'
  })
  @Column('uuid', { name: 'model_id' })
  modelId: UUID

  @ForeignKey(() => SupplierTypeOrmEntity, {
    name: 'FK_model_supplier_specs_supplier',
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
}
