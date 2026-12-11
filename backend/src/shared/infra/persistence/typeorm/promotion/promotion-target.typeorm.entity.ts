import { UUID } from 'crypto'
import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn
} from 'typeorm'
import { CategoryTypeOrmEntity } from '@/shared/infra/persistence/typeorm/category/category.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { PromotionTypeOrmEntity } from '@/shared/infra/persistence/typeorm/promotion/promotion.typeorm.entity'

/**
 * As regras que dependem do tipo da promoção (preço fixo só por modelo,
 * percentual até 100) estão nos gatilhos da migração CreatePromotions.
 */
@Entity('promotion_targets')
@Check(
  'CHK_promotion_targets_one_scope',
  `"product_model_id" IS NULL OR "category_id" IS NULL`
)
@Check('CHK_promotion_targets_value', `"value" > 0`)
@Check(
  'CHK_promotion_targets_limit_model',
  `"unit_limit" IS NULL OR "product_model_id" IS NOT NULL`
)
@Check(
  'CHK_promotion_targets_limit_positive',
  `"unit_limit" IS NULL OR "unit_limit" >= 0`
)
@Check(
  'CHK_promotion_targets_consumed',
  `"units_consumed" >= 0 AND ("unit_limit" IS NULL OR "units_consumed" <= "unit_limit")`
)
@Index('IDX_promotion_targets_promotion_id', ['promotionId'])
@Index('IDX_promotion_targets_product_model_id', ['productModelId'])
@Index('IDX_promotion_targets_category_id', ['categoryId'])
export class PromotionTargetTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @ForeignKey(() => PromotionTypeOrmEntity, {
    name: 'FK_promotion_targets_promotion',
    onDelete: 'CASCADE'
  })
  @Column('uuid', { name: 'promotion_id' })
  promotionId: UUID

  @ForeignKey(() => ProductModelTypeOrmEntity, {
    name: 'FK_promotion_targets_product_model'
  })
  @Column('uuid', { name: 'product_model_id', nullable: true })
  productModelId: UUID | null

  @ForeignKey(() => CategoryTypeOrmEntity, {
    name: 'FK_promotion_targets_category'
  })
  @Column('uuid', { name: 'category_id', nullable: true })
  categoryId: UUID | null

  @Column('numeric', { name: 'value', precision: 12, scale: 2 })
  value: string

  @Column('integer', { name: 'unit_limit', nullable: true })
  unitLimit: number | null

  @Column('integer', { name: 'units_consumed', default: 0 })
  unitsConsumed: number
}
