import { UUID } from 'crypto'
import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn
} from 'typeorm'
import { CampaignTypeOrmEntity } from '@/shared/infra/persistence/typeorm/campaign/campaign.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'

/**
 * A unicidade do código sem diferenciar maiúsculas (índice parcial em
 * UPPER("code")) está só na migração CreateCartRules: o TypeORM não declara
 * índice de expressão.
 */
@Entity('cart_rules')
@Check(
  'CHK_cart_rules_kind',
  `"kind" IN ('ORDER_DISCOUNT','BUY_X_GET_Y','BUNDLE')`
)
@Check('CHK_cart_rules_window', `"ends_at" > "starts_at"`)
@Check(
  'CHK_cart_rules_uses',
  `"uses_consumed" >= 0 AND ("max_uses" IS NULL OR "uses_consumed" <= "max_uses")`
)
@Check(
  'CHK_cart_rules_per_customer',
  `"per_customer_uses" IS NULL OR "per_customer_uses" >= 1`
)
@Check('CHK_cart_rules_max_uses', `"max_uses" IS NULL OR "max_uses" >= 1`)
@Check('CHK_cart_rules_code', `"code" IS NULL OR "code" = UPPER(BTRIM("code"))`)
@Index('IDX_cart_rules_window', ['startsAt', 'endsAt'])
export class CartRuleTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @Column('varchar', { name: 'name' })
  name: string

  @Column('varchar', { name: 'kind', length: 16 })
  kind: string

  @Column('text', { name: 'code', nullable: true })
  code: string | null

  @Column('timestamptz', { name: 'starts_at' })
  startsAt: Date

  @Column('timestamptz', { name: 'ends_at' })
  endsAt: Date

  @Column('timestamptz', { name: 'ended_at', nullable: true })
  endedAt: Date | null

  @Column('jsonb', {
    name: 'scope',
    default: () => `'{"all": false, "models": [], "categories": []}'`
  })
  scope: { models: UUID[]; categories: UUID[]; all: boolean }

  @Column('boolean', { name: 'exclude_promoted', default: false })
  excludePromoted: boolean

  @Column('boolean', { name: 'stackable', default: true })
  stackable: boolean

  @Column('integer', { name: 'priority', default: 100 })
  priority: number

  @Column('integer', { name: 'max_uses', nullable: true })
  maxUses: number | null

  @Column('integer', { name: 'uses_consumed', default: 0 })
  usesConsumed: number

  @Column('integer', { name: 'per_customer_uses', nullable: true })
  perCustomerUses: number | null

  @Column('boolean', { name: 'first_purchase_only', default: false })
  firstPurchaseOnly: boolean

  @Column('numeric', {
    name: 'min_order_total',
    precision: 12,
    scale: 2,
    nullable: true
  })
  minOrderTotal: string | null

  @Column('integer', { name: 'min_items', nullable: true })
  minItems: number | null

  @Column('jsonb', { name: 'params' })
  params: Record<string, unknown>

  @Index('IDX_cart_rules_campaign_id')
  @ForeignKey(() => CampaignTypeOrmEntity, {
    name: 'FK_cart_rules_campaign',
    onDelete: 'SET NULL'
  })
  @Column('uuid', { name: 'campaign_id', nullable: true })
  campaignId: UUID | null

  @ForeignKey(() => UserTypeOrmEntity, { name: 'FK_cart_rules_created_by' })
  @Column('uuid', { name: 'created_by' })
  createdBy: UUID

  @Column('timestamptz', { name: 'created_at', default: () => 'now()' })
  createdAt: Date
}
