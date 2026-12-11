import { UUID } from 'crypto'
import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn
} from 'typeorm'
import { OrderTypeOrmEntity } from '@/shared/infra/persistence/typeorm/order/order.typeorm.entity'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { PromotionTargetTypeOrmEntity } from '@/shared/infra/persistence/typeorm/promotion/promotion-target.typeorm.entity'
import { PromotionTypeOrmEntity } from '@/shared/infra/persistence/typeorm/promotion/promotion.typeorm.entity'

/** Item do pedido: o preço unitário é o do servidor no momento do pedido. */
@Entity('order_items')
@Check('CHK_order_items_quantity', `"quantity" >= 1`)
@Check(
  'CHK_order_items_availability',
  `"availability" IN ('UNKNOWN','HAVE','MISSING')`
)
@Check('CHK_order_items_discount', `"discount" >= 0`)
@Check('CHK_order_items_retired', `"retired_quantity" BETWEEN 0 AND "quantity"`)
@Index('IDX_order_items_order_id', ['orderId'])
@Index('IDX_order_items_product_model_id', ['productModelId'])
@Index('IDX_order_items_promotion_target_id', ['promotionTargetId'])
export class OrderItemTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @ForeignKey(() => OrderTypeOrmEntity, {
    name: 'FK_order_items_order',
    onDelete: 'CASCADE'
  })
  @Column('uuid', { name: 'order_id' })
  orderId: UUID

  @ForeignKey(() => ProductModelTypeOrmEntity, {
    name: 'FK_order_items_product_model'
  })
  @Column('uuid', { name: 'product_model_id' })
  productModelId: UUID

  @Column('integer', { name: 'quantity' })
  quantity: number

  @Column('numeric', { name: 'unit_price', precision: 10, scale: 2 })
  unitPrice: string

  @Column('varchar', { name: 'availability', length: 10, default: 'UNKNOWN' })
  availability: string

  @Column('integer', { name: 'retired_quantity', default: 0 })
  retiredQuantity: number

  /** Preço do modelo sem promoção no momento do pedido; nulo em dado antigo sem backfill. */
  @Column('numeric', {
    name: 'base_price',
    precision: 12,
    scale: 2,
    nullable: true
  })
  basePrice: string | null

  @ForeignKey(() => PromotionTypeOrmEntity, {
    name: 'FK_order_items_promotion',
    onDelete: 'SET NULL'
  })
  @Column('uuid', { name: 'promotion_id', nullable: true })
  promotionId: UUID | null

  @ForeignKey(() => PromotionTargetTypeOrmEntity, {
    name: 'FK_order_items_promotion_target',
    onDelete: 'SET NULL'
  })
  @Column('uuid', { name: 'promotion_target_id', nullable: true })
  promotionTargetId: UUID | null

  /** Desconto de regras de carrinho rateado neste item (total da linha, não por unidade). */
  @Column('numeric', { name: 'discount', precision: 12, scale: 2, default: 0 })
  discount: string

  /** Desconto da venda (só as peças vendidas), gravado na confirmação; nulo antes dela. */
  @Column('numeric', {
    name: 'confirmed_discount',
    precision: 12,
    scale: 2,
    nullable: true
  })
  confirmedDiscount: string | null
}
