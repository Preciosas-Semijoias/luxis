import { UUID } from 'crypto'
import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn
} from 'typeorm'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'

/** numeric volta como string do driver. */
const distanceTransformer = {
  to: (value?: number | null) => value ?? null,
  from: (value?: string | number | null) =>
    value === null || value === undefined ? null : Number(value)
}

/**
 * Pedido de contato da cliente do site (pedido). `reseller_id` nulo =
 * atendido pela administração. `distance_km` é interna: nunca sai em endpoint.
 */
@Entity('orders')
@Check(
  'CHK_orders_assigned_by',
  `"assigned_by" IN ('NEAREST','ROUND_ROBIN','FALLBACK_ADMIN','CATALOG_LINK')`
)
@Check(
  'CHK_orders_status',
  `"status" IN ('NEW','CONTACTED','CONFIRMED','LOST','EXPIRED')`
)
@Index('UQ_orders_code', ['code'], { unique: true })
@Index('IDX_orders_reseller_status', ['resellerId', 'status'])
@Index('IDX_orders_customer_id', ['customerId'])
@Index('IDX_orders_created_at', ['createdAt'])
@Index('IDX_orders_customer_items_created', [
  'customerId',
  'itemsKey',
  'createdAt'
])
export class OrderTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @Column('varchar', { name: 'code', length: 6 })
  code: string

  @ForeignKey(() => CustomerTypeOrmEntity, {
    name: 'FK_orders_customer',
    onDelete: 'CASCADE'
  })
  @Column('uuid', { name: 'customer_id' })
  customerId: UUID

  @ForeignKey(() => UserTypeOrmEntity, {
    name: 'FK_orders_reseller',
    onDelete: 'SET NULL'
  })
  @Column('uuid', { name: 'reseller_id', nullable: true })
  resellerId: UUID | null

  @Column('varchar', { name: 'assigned_by', length: 20 })
  assignedBy: string

  @Column('numeric', {
    name: 'distance_km',
    precision: 7,
    scale: 2,
    nullable: true,
    transformer: distanceTransformer
  })
  distanceKm: number | null

  @Column('varchar', { name: 'status', length: 20, default: 'NEW' })
  status: string

  @Column('timestamp', { name: 'wa_opened_at', nullable: true })
  waOpenedAt: Date | null

  @Column('timestamp', { name: 'contacted_at', nullable: true })
  contactedAt: Date | null

  /** md5 do carrinho (ver `orderItemsKey`): idempotência e substituição. */
  @Column('varchar', { name: 'items_key', length: 32 })
  itemsKey: string

  /** true = pedido que existia antes dos itens (um modelo, quantidade 1). */
  @Column('boolean', { name: 'migrated', default: false })
  migrated: boolean

  /** Quando o pedido virou venda (confirmação). */
  @Column('timestamp', { name: 'confirmed_at', nullable: true })
  confirmedAt: Date | null

  /** Motivo de a administração ter mantido o preço do pedido na confirmação. */
  @Column('text', { name: 'price_kept_reason', nullable: true })
  priceKeptReason: string | null

  @Column('timestamp', { name: 'created_at', default: () => 'now()' })
  createdAt: Date

  @Column('timestamp', { name: 'updated_at', default: () => 'now()' })
  updatedAt: Date
}
