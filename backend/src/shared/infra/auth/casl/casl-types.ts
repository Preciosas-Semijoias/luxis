import { Batch } from '@/modules/batch/domain/entities/batch.entity'
import { Campaign } from '@/modules/campaign/domain/entities/campaign.entity'
import { CartRule } from '@/modules/cart-rule/domain/entities/cart-rule.entity'
import { Category } from '@/modules/category/domain/entities/category.entity'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { Inventory } from '@/modules/inventory/domain/entities/inventory.entity'
import { Order } from '@/modules/order/domain/entities/order.entity'
import { OwnershipTransfer } from '@/modules/ownership-transfer/domain/entities/ownership-transfer.entity'
import { PasswordResetRequest } from '@/modules/auth/domain/entities/password-reset-request.entity'
import { Promotion } from '@/modules/promotion/domain/entities/promotion.entity'
import { Product } from '@/modules/product/domain/entities/product.entity'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { QualityOccurrence } from '@/modules/quality/domain/entities/quality-occurrence.entity'
import { Return } from '@/modules/return/domain/entities/return.entity'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { Shipment } from '@/modules/shipment/domain/entities/shipment.entity'
import { SiteSettings } from '@/modules/site-settings/domain/entities/site-settings.entity'
import { Supplier } from '@/modules/supplier/domain/entities/supplier.entity'
import { User } from '@/modules/user/domain/entities/user.entity'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { InferSubjects, Ability } from '@casl/ability'

export type Subjects =
  | InferSubjects<typeof Batch>
  | InferSubjects<typeof Campaign>
  | InferSubjects<typeof CartRule>
  | InferSubjects<typeof Category>
  | InferSubjects<typeof Customer>
  | InferSubjects<typeof Inventory>
  | InferSubjects<typeof Order>
  | InferSubjects<typeof OwnershipTransfer>
  | InferSubjects<typeof PasswordResetRequest>
  | InferSubjects<typeof Product>
  | InferSubjects<typeof ProductModel>
  | InferSubjects<typeof Promotion>
  | InferSubjects<typeof QualityOccurrence>
  | InferSubjects<typeof Return>
  | InferSubjects<typeof Sale>
  | InferSubjects<typeof Shipment>
  | InferSubjects<typeof SiteSettings>
  | InferSubjects<typeof Supplier>
  | InferSubjects<typeof User>
  | 'admin-kpi'
  | 'reseller-kpi'
  | 'audit-log'
  | 'all'

export type AppAbility = Ability<[Actions, Subjects]>
