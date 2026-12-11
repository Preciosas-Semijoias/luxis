import { UUID } from 'crypto'
import {
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn,
  Unique
} from 'typeorm'
import { CartRuleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/cart-rule/cart-rule.typeorm.entity'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { OrderTypeOrmEntity } from '@/shared/infra/persistence/typeorm/order/order.typeorm.entity'

/** Um resgate por regra e pedido; base do limite por cliente. */
@Entity('cart_rule_redemptions')
@Unique('UQ_cart_rule_redemptions_rule_order', ['ruleId', 'orderId'])
@Index('IDX_cart_rule_redemptions_customer', ['ruleId', 'customerId'])
export class CartRuleRedemptionTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @ForeignKey(() => CartRuleTypeOrmEntity, {
    name: 'FK_cart_rule_redemptions_rule'
  })
  @Column('uuid', { name: 'rule_id' })
  ruleId: UUID

  @ForeignKey(() => OrderTypeOrmEntity, {
    name: 'FK_cart_rule_redemptions_order',
    onDelete: 'CASCADE'
  })
  @Column('uuid', { name: 'order_id' })
  orderId: UUID

  @ForeignKey(() => CustomerTypeOrmEntity, {
    name: 'FK_cart_rule_redemptions_customer',
    onDelete: 'CASCADE'
  })
  @Column('uuid', { name: 'customer_id' })
  customerId: UUID

  @Column('numeric', { name: 'discount', precision: 12, scale: 2 })
  discount: string

  @Column('timestamptz', { name: 'created_at', default: () => 'now()' })
  createdAt: Date
}
