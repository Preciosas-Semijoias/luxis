import { AdminKpiCaslRule } from '@/shared/infra/auth/casl/rules/admin-kpi.rules'
import { ResellerKpiCaslRule } from '@/shared/infra/auth/casl/rules/reseller-kpi.rules'
import { AppController } from '@/app.controller'
import { ConfigModule } from '@/shared/config/config.module'
import { databaseConfig } from '@/shared/config/database.config'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CaslRuleBuilder } from '@/shared/infra/auth/casl/interfaces/casl-rules.builder'
import { SaleCaslRule } from '@/shared/infra/auth/casl/rules/sale.rules'
import { UserCaslRule } from '@/shared/infra/auth/casl/rules/user.rules'
import { BatchCaslRule } from '@/shared/infra/auth/casl/rules/batch.rules'
import { CategoryCaslRule } from '@/shared/infra/auth/casl/rules/category.rules'
import { OwnershipTransferCaslRule } from '@/shared/infra/auth/casl/rules/ownership-transfer.rules'
import { ProductCaslRule } from '@/shared/infra/auth/casl/rules/product.rules'
import { ProductModelCaslRule } from '@/shared/infra/auth/casl/rules/product-model.rules'
import { ShipmentCaslRule } from '@/shared/infra/auth/casl/rules/shipment.rules'
import { Module, forwardRef } from '@nestjs/common'
import { PassportModule } from '@nestjs/passport'
import { TypeOrmModule } from '@nestjs/typeorm'
import { LoggerModule } from 'nestjs-pino'
import { LoggingModule } from '@/shared/infra/logging/logging.module'
import { BatchModule } from '@/modules/batch/batch.module'
import { CategoryModule } from '@/modules/category/category.module'
import { OwnershipTransferModule } from '@/modules/ownership-transfer/ownership-transfer.module'
import { ProductModule } from '@/modules/product/product.module'
import { ProductModelModule } from '@/modules/product-model/product-model.module'
import { SaleModule } from '@/modules/sale/sale.module'
import { ShipmentModule } from '@/modules/shipment/shipment.module'
import { UserModule } from '@/modules/user/user.module'
import { SupplierModule } from '@/modules/supplier/supplier.module'
import { SupplierCaslRule } from '@/shared/infra/auth/casl/rules/supplier.rules'
import { ReturnModule } from '@/modules/return/return.module'
import { ReturnCaslRule } from '@/shared/infra/auth/casl/rules/return.rules'
import { CustomerModule } from '@/modules/customer/customer.module'
import { CustomerCaslRule } from '@/shared/infra/auth/casl/rules/customer.rules'
import { AuthModule } from '@/modules/auth/auth.module'
import { AppConfigService } from '@/shared/config/app-config.service'
import { InventoryModule } from '@/modules/inventory/inventory.module'
import { SeedsModule } from '@/shared/infra/database/seeds/seeds.module'
import { FavoriteModule } from '@/modules/favorite/favorite.module'
import { ThrottlerModule } from '@nestjs/throttler'
import { ClientIpModule } from '@/shared/infra/http/client-ip.module'
import { ClientIpThrottlerGuard } from '@/shared/infra/http/client-ip-throttler.guard'
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core'
import { DataSource, DataSourceOptions } from 'typeorm'
import { applyAuditContext } from '@/shared/infra/audit/audit-connection'
import { AccessAuditModule } from '@/shared/infra/audit/access-audit.module'
import { AuditActorInterceptor } from '@/shared/infra/audit/audit-actor.interceptor'
import { auditContext } from '@/shared/infra/audit/audit-context'
import { HideCostInterceptor } from '@/shared/infra/interceptors/hide-cost.interceptor'
import { AdminKpiModule } from '@/modules/kpi/admin/admin-kpi.module'
import { ResellerKpiModule } from '@/modules/kpi/reseller/reseller-kpi.module'
import { InventoryCaslRule } from '@/shared/infra/auth/casl/rules/inventory.rules'
import { PasswordResetRequestCaslRule } from '@/shared/infra/auth/casl/rules/password-reset-request.rules'
import { SiteSettingsModule } from '@/modules/site-settings/site-settings.module'
import { CartRuleCaslRule } from '@/shared/infra/auth/casl/rules/cart-rule.rules'
import { AuditModule } from '@/modules/audit/audit.module'
import { AuditCaslRule } from '@/shared/infra/auth/casl/rules/audit.rules'
import { CampaignCaslRule } from '@/shared/infra/auth/casl/rules/campaign.rules'
import { PromotionCaslRule } from '@/shared/infra/auth/casl/rules/promotion.rules'
import { SiteSettingsCaslRule } from '@/shared/infra/auth/casl/rules/site-settings.rules'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { LOG_REDACTION } from '@/shared/infra/logging/redact.config'
import { CatalogModule } from '@/modules/catalog/catalog.module'
import { CartQuoteModule } from '@/modules/cart-rule/cart-quote.module'
import { CampaignModule } from '@/modules/campaign/campaign.module'
import { CartRuleAdminModule } from '@/modules/cart-rule/cart-rule-admin.module'
import { OrderModule } from '@/modules/order/order.module'
import { QualityModule } from '@/modules/quality/quality.module'
import { SpecsModule } from '@/modules/specs/specs.module'
import { ResellerCatalogModule } from '@/modules/reseller-catalog/reseller-catalog.module'
import { QualityCaslRule } from '@/shared/infra/auth/casl/rules/quality.rules'
import { OrderCaslRule } from '@/shared/infra/auth/casl/rules/order.rules'
import { GlobalExceptionFilter } from '@/shared/infra/filters/http-exceptions.filter'

@Module({
  imports: [
    ConfigModule,
    ClientIpModule,
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        throttlers: [
          {
            ttl: config.getThrottleTtl(),
            limit: config.getThrottleLimit()
          }
        ]
      })
    }),
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        pinoHttp: {
          transport: config.isProduction()
            ? undefined
            : {
                target: 'pino-pretty',
                options: {
                  singleLine: true,
                  colorize: true,
                  levelFirst: true,
                  translateTime: 'SYS:standard'
                }
              },
          level: config.getLogLevel(),
          // IP real e id da requisição (os mesmos do histórico)
          customProps: () => {
            const audit = auditContext.current()
            return audit
              ? { clientIp: audit.ip, requestId: audit.requestId }
              : {}
          },
          // Nunca logar CPF, e-mail, telefone, credenciais, cookies, tokens
          // ou o código do link de catálogo
          ...LOG_REDACTION
        }
      })
    }),
    LoggingModule,
    AccessAuditModule,
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [AppConfigService],
      useFactory: databaseConfig,
      // Cada conexão leva ao banco quem está agindo (histórico de ações).
      dataSourceFactory: async (options) =>
        applyAuditContext(
          new DataSource(options as DataSourceOptions)
        ).initialize()
    }),
    PassportModule,
    forwardRef(() => BatchModule),
    forwardRef(() => CategoryModule),
    forwardRef(() => OwnershipTransferModule),
    forwardRef(() => ProductModule),
    forwardRef(() => ProductModelModule),
    forwardRef(() => SaleModule),
    forwardRef(() => ShipmentModule),
    forwardRef(() => UserModule),
    forwardRef(() => SupplierModule),
    forwardRef(() => ReturnModule),
    forwardRef(() => CustomerModule),
    forwardRef(() => AuthModule),
    forwardRef(() => InventoryModule),
    forwardRef(() => SeedsModule),
    forwardRef(() => AdminKpiModule),
    forwardRef(() => ResellerKpiModule),
    forwardRef(() => SiteSettingsModule),
    CatalogModule,
    FavoriteModule,
    CustomerAuthModule,
    forwardRef(() => OrderModule),
    CartQuoteModule,
    CartRuleAdminModule,
    CampaignModule,
    forwardRef(() => QualityModule),
    forwardRef(() => SpecsModule),
    ResellerCatalogModule,
    AuditModule
  ],
  controllers: [AppController],
  providers: [
    GlobalExceptionFilter,
    CaslAbilityFactory,
    SaleCaslRule,
    UserCaslRule,
    BatchCaslRule,
    CategoryCaslRule,
    OwnershipTransferCaslRule,
    ProductCaslRule,
    ProductModelCaslRule,
    ShipmentCaslRule,
    SupplierCaslRule,
    ReturnCaslRule,
    CustomerCaslRule,
    InventoryCaslRule,
    AdminKpiCaslRule,
    ResellerKpiCaslRule,
    PasswordResetRequestCaslRule,
    SiteSettingsCaslRule,
    OrderCaslRule,
    PromotionCaslRule,
    CartRuleCaslRule,
    CampaignCaslRule,
    QualityCaslRule,
    AuditCaslRule,
    {
      provide: 'CASL_RULE_BUILDERS',
      useFactory: (
        saleRule: SaleCaslRule,
        userRule: UserCaslRule,
        batchRule: BatchCaslRule,
        categoryRule: CategoryCaslRule,
        ownershipTransferRule: OwnershipTransferCaslRule,
        productRule: ProductCaslRule,
        productModelRule: ProductModelCaslRule,
        shipmentRule: ShipmentCaslRule,
        supplierRule: SupplierCaslRule,
        returnRule: ReturnCaslRule,
        customerRule: CustomerCaslRule,
        inventoryRule: InventoryCaslRule,
        adminKpiCaslRule: AdminKpiCaslRule,
        resellerKpiCaslRule: ResellerKpiCaslRule,
        passwordResetRequestRule: PasswordResetRequestCaslRule,
        siteSettingsRule: SiteSettingsCaslRule,
        orderRule: OrderCaslRule,
        promotionRule: PromotionCaslRule,
        cartRuleRule: CartRuleCaslRule,
        campaignRule: CampaignCaslRule,
        qualityRule: QualityCaslRule,
        auditRule: AuditCaslRule
      ): CaslRuleBuilder[] => [
        saleRule,
        userRule,
        batchRule,
        categoryRule,
        ownershipTransferRule,
        productRule,
        productModelRule,
        shipmentRule,
        supplierRule,
        returnRule,
        customerRule,
        inventoryRule,
        adminKpiCaslRule,
        resellerKpiCaslRule,
        passwordResetRequestRule,
        siteSettingsRule,
        orderRule,
        promotionRule,
        cartRuleRule,
        campaignRule,
        qualityRule,
        auditRule
      ],
      inject: [
        SaleCaslRule,
        UserCaslRule,
        BatchCaslRule,
        CategoryCaslRule,
        OwnershipTransferCaslRule,
        ProductCaslRule,
        ProductModelCaslRule,
        ShipmentCaslRule,
        SupplierCaslRule,
        ReturnCaslRule,
        CustomerCaslRule,
        InventoryCaslRule,
        AdminKpiCaslRule,
        ResellerKpiCaslRule,
        PasswordResetRequestCaslRule,
        SiteSettingsCaslRule,
        OrderCaslRule,
        PromotionCaslRule,
        CartRuleCaslRule,
        CampaignCaslRule,
        QualityCaslRule,
        AuditCaslRule
      ]
    },
    {
      provide: APP_GUARD,
      useClass: ClientIpThrottlerGuard
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: HideCostInterceptor
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditActorInterceptor
    }
  ],
  exports: [CaslAbilityFactory, 'CASL_RULE_BUILDERS']
})
export class AppModule {}
