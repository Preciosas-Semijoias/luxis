import { UUID } from 'crypto'
import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'

/** Peça favoritada por uma cliente logada. Apagar a cliente ou o modelo apaga a linha. */
@Entity('customer_favorites')
@Index('IDX_customer_favorites_product_model_id', ['productModelId'])
export class CustomerFavoriteTypeOrmEntity {
  @ForeignKey(() => CustomerTypeOrmEntity, {
    name: 'FK_customer_favorites_customer',
    onDelete: 'CASCADE'
  })
  @PrimaryColumn('uuid', { name: 'customer_id' })
  customerId: UUID

  @ForeignKey(() => ProductModelTypeOrmEntity, {
    name: 'FK_customer_favorites_model',
    onDelete: 'CASCADE'
  })
  @PrimaryColumn('uuid', { name: 'product_model_id' })
  productModelId: UUID

  @Column('timestamptz', { name: 'created_at', default: () => 'now()' })
  createdAt: Date
}
