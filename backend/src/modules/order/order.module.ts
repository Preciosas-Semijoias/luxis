import { forwardRef, Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AppModule } from '@/app.module'
import { CartRuleModule } from '@/modules/cart-rule/cart-rule.module'
import { CATALOG_QUERY_REPOSITORY } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { CustomerPortfolioService } from '@/modules/customer-portfolio/application/services/customer-portfolio.service'
import { OrderRetentionService } from '@/modules/order/application/services/order-retention.service'
import { CreateOrderUseCase } from '@/modules/order/application/use-cases/create-order.use-case'
import { ConfirmOrderUseCase } from '@/modules/order/application/use-cases/confirm-order.use-case'
import { PreviewOrderConfirmationUseCase } from '@/modules/order/application/use-cases/preview-order-confirmation.use-case'
import { GetOrderUseCase } from '@/modules/order/application/use-cases/get-order.use-case'
import { SetOrderItemAvailabilityUseCase } from '@/modules/order/application/use-cases/set-order-item-availability.use-case'
import { GetOrderPageUseCase } from '@/modules/order/application/use-cases/get-order-page.use-case'
import { GetMyOrdersUseCase } from '@/modules/order/application/use-cases/get-my-orders.use-case'
import { MarkOrderWaOpenedUseCase } from '@/modules/order/application/use-cases/mark-order-wa-opened.use-case'
import { UpdateOrderStatusUseCase } from '@/modules/order/application/use-cases/update-order-status.use-case'
import { ORDER_REPOSITORY } from '@/modules/order/domain/repositories/order.repository'
import { OrderController } from '@/modules/order/presentation/order.controller'
import { PublicOrderController } from '@/modules/order/presentation/public-order.controller'
import { PromotionModule } from '@/modules/promotion/promotion.module'
import { SaleModule } from '@/modules/sale/sale.module'
import { PricingModule } from '@/modules/pricing/pricing.module'
import { ResellerCatalogModule } from '@/modules/reseller-catalog/reseller-catalog.module'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { CustomerPortfolioTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.entity'
import { CustomerPortfolioTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.repository'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { CustomerTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
import { OrderTypeOrmRepository } from '@/shared/infra/persistence/typeorm/order/order.typeorm.repository'
import { SiteSettingsTypeOrmEntity } from '@/shared/infra/persistence/typeorm/site-settings/site-settings.typeorm.entity'
import { SiteSettingsTypeOrmRepository } from '@/shared/infra/persistence/typeorm/site-settings/site-settings.typeorm.repository'

/**
 * Pedidos: pedido de contato da cliente do site, roteado para a revendedora
 * mais próxima com a peça (ou para a administração). Rotas públicas (cliente
 * Cognito) em `public/v1/orders`; rotas internas em `orders`.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CustomerTypeOrmEntity,
      CustomerPortfolioTypeOrmEntity,
      SiteSettingsTypeOrmEntity
    ]),
    // guards de cliente (Cognito) e Origin
    CustomerAuthModule,
    // cotação de preço do carrinho (único ponto que calcula preço)
    PricingModule,
    // dona do link de catálogo e as peças que estão com ela
    ResellerCatalogModule,
    // regras de carrinho: consumo e devolução do uso na confirmação
    CartRuleModule,
    // limite de unidades da promoção: consumido na confirmação
    PromotionModule,
    // CreateSaleUseCase: a confirmação cria a venda pelas strategies do papel
    SaleModule,
    forwardRef(() => AppModule)
  ],
  controllers: [PublicOrderController, OrderController],
  providers: [
    CustomLogger,
    AppConfigService,
    CreateOrderUseCase,
    MarkOrderWaOpenedUseCase,
    GetMyOrdersUseCase,
    GetOrderPageUseCase,
    UpdateOrderStatusUseCase,
    GetOrderUseCase,
    SetOrderItemAvailabilityUseCase,
    PreviewOrderConfirmationUseCase,
    ConfirmOrderUseCase,
    OrderRetentionService,
    { provide: ORDER_REPOSITORY, useClass: OrderTypeOrmRepository },
    { provide: 'CustomerRepository', useClass: CustomerTypeOrmRepository },
    {
      provide: 'CustomerPortfolioRepository',
      useClass: CustomerPortfolioTypeOrmRepository
    },
    { provide: 'CustomerPortfolioService', useClass: CustomerPortfolioService },
    {
      provide: 'SiteSettingsRepository',
      useClass: SiteSettingsTypeOrmRepository
    },
    // visibilidade do catálogo: a mesma implementação do catálogo público
    {
      provide: CATALOG_QUERY_REPOSITORY,
      useClass: CatalogTypeOrmQueryRepository
    },
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ]
})
export class OrderModule {}
