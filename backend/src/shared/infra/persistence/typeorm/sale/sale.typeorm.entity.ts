import { Column, Entity, ForeignKey, PrimaryColumn, Index } from 'typeorm'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { OrderTypeOrmEntity } from '@/shared/infra/persistence/typeorm/order/order.typeorm.entity'
import { UUID } from 'crypto'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'

@Entity('sales')
@Index('IDX_sales_reseller_id', ['resellerId'])
@Index('IDX_sales_status', ['status'])
@Index('IDX_sales_sale_date', ['saleDate'])
@Index('IDX_sales_customer_id', ['customerId'])
@Index('IDX_sales_reseller_id_sale_date', ['resellerId', 'saleDate'])
export class SaleTypeOrmEntity {
  @PrimaryColumn('uuid')
  id: UUID

  @ForeignKey(() => CustomerTypeOrmEntity, {
    name: 'FK_sales_customer',
    onDelete: 'RESTRICT'
  })
  @Column('uuid', { name: 'customer_id', nullable: true })
  customerId: UUID

  @Index('IDX_sales_order_id')
  @ForeignKey(() => OrderTypeOrmEntity, {
    name: 'FK_sales_order',
    onDelete: 'SET NULL'
  })
  @Column('uuid', { name: 'order_id', nullable: true })
  orderId: UUID | null

  @Column('uuid', { name: 'reseller_id' })
  resellerId: UUID

  @Column('uuid', { array: true, name: 'product_ids' })
  productIds: UUID[]

  @Column('date', { name: 'sale_date' })
  saleDate: Date

  @Column('decimal', { precision: 10, scale: 2, name: 'total_amount' })
  totalAmount: string

  @Column('enum', { name: 'payment_method', enum: PaymentMethod })
  paymentMethod: PaymentMethod

  @Column('int', { name: 'number_installments' })
  numberInstallments: number

  @Column('int', { name: 'installments_interval' })
  installmentsInterval: number

  @Column('enum', { name: 'status', enum: SaleStatus })
  status: SaleStatus

  @Column('int', { name: 'installments_paid', default: 0 })
  installmentsPaid: number

  @Column('simple-json', { name: 'installments', nullable: true })
  installments?: boolean[]
}
