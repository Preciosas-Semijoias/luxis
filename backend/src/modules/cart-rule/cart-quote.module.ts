import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { GetCartQuoteUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-quote.use-case'
import { PublicCartQuoteController } from '@/modules/cart-rule/presentation/public-cart-quote.controller'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { ORDER_REPOSITORY } from '@/modules/order/domain/repositories/order.repository'
import { PricingModule } from '@/modules/pricing/pricing.module'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { CustomerTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
import { OrderTypeOrmRepository } from '@/shared/infra/persistence/typeorm/order/order.typeorm.repository'
import { OptionalCustomerAuthGuard } from '@/shared/infra/auth/customer/optional-customer-auth.guard'

/**
 * Cotação pública do carrinho. Módulo à parte do `CartRuleModule` (que o
 * `PricingModule` importa) para não criar ciclo com o preço.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([CustomerTypeOrmEntity]),
    // COGNITO_PORT para o guard opcional
    CustomerAuthModule,
    PricingModule
  ],
  controllers: [PublicCartQuoteController],
  providers: [
    GetCartQuoteUseCase,
    OptionalCustomerAuthGuard,
    { provide: ORDER_REPOSITORY, useClass: OrderTypeOrmRepository },
    { provide: 'CustomerRepository', useClass: CustomerTypeOrmRepository }
  ]
})
export class CartQuoteModule {}
