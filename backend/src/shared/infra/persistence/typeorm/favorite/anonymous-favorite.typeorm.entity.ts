import { UUID } from 'crypto'
import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'

/**
 * Favorito de um aparelho anônimo (contador de interesse). `visitor_id` é um
 * UUID aleatório do navegador, sem dado pessoal; nunca se grava IP nem agente.
 */
@Entity('anonymous_favorites')
@Index('IDX_anonymous_favorites_product_model_id', ['productModelId'])
@Index('IDX_anonymous_favorites_last_seen_at', ['lastSeenAt'])
export class AnonymousFavoriteTypeOrmEntity {
  @PrimaryColumn('uuid', { name: 'visitor_id' })
  visitorId: UUID

  @ForeignKey(() => ProductModelTypeOrmEntity, {
    name: 'FK_anonymous_favorites_model',
    onDelete: 'CASCADE'
  })
  @PrimaryColumn('uuid', { name: 'product_model_id' })
  productModelId: UUID

  @Column('timestamptz', { name: 'created_at', default: () => 'now()' })
  createdAt: Date

  @Column('timestamptz', { name: 'last_seen_at', default: () => 'now()' })
  lastSeenAt: Date
}
