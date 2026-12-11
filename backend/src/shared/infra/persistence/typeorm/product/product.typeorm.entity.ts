import { Column, Entity, PrimaryColumn, Index } from 'typeorm'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { UUID } from 'crypto'

@Entity('products')
@Index('IDX_products_batch_id', ['batchId'])
@Index('IDX_products_model_id', ['modelId'])
@Index('IDX_products_status', ['status'])
export class ProductTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @Column({ name: 'serial_number' })
  serialNumber: string

  @Column('uuid', { name: 'model_id' })
  modelId: UUID

  @Column('uuid', { name: 'batch_id' })
  batchId: UUID

  @Column('decimal', { precision: 10, scale: 2, name: 'unit_cost' })
  unitCost: string

  @Column('decimal', {
    precision: 8,
    scale: 3,
    name: 'measured_weight_g',
    nullable: true
  })
  measuredWeightG: string | null

  @Column('decimal', { precision: 10, scale: 2, name: 'sale_price' })
  salePrice: string

  @Column('enum', { name: 'status', enum: ProductStatus })
  status: ProductStatus

  @Column('timestamp', {
    name: 'created_at',
    default: () => 'CURRENT_TIMESTAMP'
  })
  createdAt: Date
}
