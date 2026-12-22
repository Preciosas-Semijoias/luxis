import { ProductModelStatus } from '@/modules/product-model/domain/enums/product-model-status.enum'
import { UUID } from 'crypto'
import {
  Column,
  Entity,
  PrimaryColumn,
  Index,
  OneToMany,
  Unique
} from 'typeorm'
import type { ProductModelImageTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model-image.typeorm.entity'

@Entity('product_models')
@Index('IDX_product_models_category_id', ['categoryId'])
@Unique('UQ_product_models_slug', ['slug'])
@Unique('UQ_product_models_category_code', ['categoryId', 'code'])
// Um modelo por (nome normalizado, categoria): ver MergeDuplicateProductModels.
@Index('UQ_product_models_identity_category', ['identityKey', 'categoryId'], {
  unique: true
})
// Índices parciais para a consulta do catálogo (só modelos publicados).
@Index('IDX_product_models_published_at', ['publishedAt'], {
  where: '"published_at" IS NOT NULL'
})
@Index('IDX_product_models_featured_sort', ['isFeatured', 'sortOrder'], {
  where: '"published_at" IS NOT NULL'
})
export class ProductModelTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @Column({ name: 'name' })
  name: string

  /** Nome normalizado (modelIdentityKey); gravado pelo repositório. */
  @Column('varchar', { name: 'identity_key' })
  identityKey: string

  /** Sigla da tag e do número de série; vazia só até o repositório gerar. */
  @Column('varchar', { name: 'code', length: 5, nullable: true })
  code: string | null

  @Column('uuid', { name: 'category_id' })
  categoryId: UUID

  @Column('decimal', { precision: 10, scale: 2, name: 'suggested_price' })
  suggestedPrice: string

  @Column({ name: 'description', nullable: true })
  description: string

  @Column({ name: 'photo_url' })
  photoUrl: string

  @Column({
    type: 'enum',
    enum: ProductModelStatus,
    default: ProductModelStatus.ACTIVE,
    name: 'status'
  })
  status: ProductModelStatus

  @Column('varchar', { name: 'slug', length: 80 })
  slug: string

  @Column('timestamp', { name: 'published_at', nullable: true })
  publishedAt: Date | null

  @Column('boolean', { name: 'is_featured', default: false })
  isFeatured: boolean

  @Column('int', { name: 'sort_order', default: 0 })
  sortOrder: number

  @OneToMany('ProductModelImageTypeOrmEntity', 'productModel')
  images: ProductModelImageTypeOrmEntity[]
}
