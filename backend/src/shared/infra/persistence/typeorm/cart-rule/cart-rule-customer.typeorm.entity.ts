import { UUID } from 'crypto'
import { Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm'
import { CartRuleTypeOrmEntity } from '@/shared/infra/persistence/typeorm/cart-rule/cart-rule.typeorm.entity'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'

/** Regra exclusiva de clientes: sem linhas aqui, vale para todos. */
@Entity('cart_rule_customers')
@Index('IDX_cart_rule_customers_customer_id', ['customerId'])
export class CartRuleCustomerTypeOrmEntity {
  @ForeignKey(() => CartRuleTypeOrmEntity, {
    name: 'FK_cart_rule_customers_rule',
    onDelete: 'CASCADE'
  })
  @PrimaryColumn('uuid', { name: 'rule_id' })
  ruleId: UUID

  @ForeignKey(() => CustomerTypeOrmEntity, {
    name: 'FK_cart_rule_customers_customer',
    onDelete: 'CASCADE'
  })
  @PrimaryColumn('uuid', { name: 'customer_id' })
  customerId: UUID
}
