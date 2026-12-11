import { UUID } from 'crypto'
import { Column, Entity, Index, PrimaryColumn } from 'typeorm'

/**
 * Registro das uniões de modelos duplicados: id e slug antigos -> modelo que sobrou.
 * O slug antigo continua resolvendo na rota pública do catálogo; as URLs de imagem
 * que não couberam na galeria (limite de 10) ficam em `overflow_image_urls`.
 */
@Entity('product_model_merges')
@Index('IDX_product_model_merges_old_slug', ['oldSlug'])
export class ProductModelMergeTypeOrmEntity {
  @PrimaryColumn('uuid', { name: 'old_id' })
  oldId: UUID

  @Column('varchar', { name: 'old_slug', length: 80 })
  oldSlug: string

  @Column('uuid', { name: 'kept_id' })
  keptId: UUID

  @Column('text', {
    name: 'overflow_image_urls',
    array: true,
    default: () => "'{}'"
  })
  overflowImageUrls: string[]

  @Column('timestamp', { name: 'merged_at', default: () => 'now()' })
  mergedAt: Date
}
