import { DataSource } from 'typeorm'
import { GetCustomerPageUseCase } from '@/modules/customer/application/use-cases/get-customer-page.use-case'
import { CustomerController } from '@/modules/customer/presentation/customer.controller'
import { CreateCustomerUseCase } from '@/modules/customer/application/use-cases/create-customer.use-case'
import { GetAllCustomerUseCase } from '@/modules/customer/application/use-cases/get-all-customer.use-case'
import { DeleteCustomerUseCase } from '@/modules/customer/application/use-cases/delete-customer.use-case'
import { GetOneCustomerUseCase } from '@/modules/customer/application/use-cases/get-one-customer.use-case'
import { UpdateCustomerUseCase } from '@/modules/customer/application/use-cases/update-customer.use-case'
import { TransferCustomerUseCase } from '@/modules/customer/application/use-cases/transfer-customer.use-case'
import { CustomerTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
import { CustomerPortfolioTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.repository'
import { CustomerPortfolioService } from '@/modules/customer-portfolio/application/services/customer-portfolio.service'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { EventDispatcher } from '@/shared/events/event-dispatcher'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CustomerPortfolioTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer-portfolio/customer-portfolio.typeorm.entity'
import { forwardRef, Module } from '@nestjs/common'
import { AppModule } from '@/app.module'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CustomerCreatedHandler } from '@/modules/customer-portfolio/application/handlers/customer-created.handler'
import { CustomerDeletedHandler } from '@/modules/customer-portfolio/application/handlers/customer-deleted.handler'
import { CustomerTransferredHandler } from '@/modules/customer-portfolio/application/handlers/customer-transferred.handler'
import { CustomerCpfService } from '@/modules/customer/application/services/customer-cpf.service'
import { CpfHasher } from '@/shared/infra/crypto/cpf-hasher'
import { CPF_VAULT } from '@/shared/infra/crypto/cpf-vault.port'
import {
  createCpfVault,
  LazyCpfVault
} from '@/shared/infra/crypto/cpf-vault.factory'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { GeocodingModule } from '@/shared/infra/geocoding/geocoding.module'
import { CustomerProfileController } from '@/modules/customer/presentation/customer-profile.controller'
import {
  CUSTOMER_EXPORT_CONTRIBUTORS,
  CustomerProfileService
} from '@/modules/customer/application/services/customer-profile.service'
import { createOrderExportContributor } from '@/modules/customer/application/services/order-export.contributor'
import { createFavoritesExportContributor } from '@/modules/favorite/application/services/favorites-export.contributor'
import { CustomerProfileLimits } from '@/modules/customer/application/services/customer-profile-limits'
@Module({
  imports: [
    CustomerAuthModule,
    GeocodingModule,
    TypeOrmModule.forFeature([
      CustomerTypeOrmEntity,
      CustomerPortfolioTypeOrmEntity
    ]),
    forwardRef(() => AppModule)
  ],
  controllers: [CustomerController, CustomerProfileController],
  providers: [
    CustomLogger,
    AppConfigService,
    CreateCustomerUseCase,
    GetAllCustomerUseCase,
    GetCustomerPageUseCase,
    GetOneCustomerUseCase,
    UpdateCustomerUseCase,
    DeleteCustomerUseCase,
    TransferCustomerUseCase,
    EventDispatcher,
    CustomerCreatedHandler,
    CustomerDeletedHandler,
    CustomerTransferredHandler,
    CustomerCpfService,
    CustomerProfileService,
    CustomerProfileLimits,
    {
      // pedidos da própria cliente entram na exportação LGPD (GET /me/export)
      provide: CUSTOMER_EXPORT_CONTRIBUTORS,
      useFactory: (dataSource: DataSource) => [
        createOrderExportContributor(dataSource),
        createFavoritesExportContributor(dataSource)
      ],
      inject: [DataSource]
    },
    {
      provide: 'CpfHasher',
      useFactory: (config: AppConfigService) =>
        new CpfHasher(config.getCpfHashKey()),
      inject: [AppConfigService]
    },
    {
      // Fora de produção resolve o adaptador só no uso (o arranque não depende
      // do cofre); em produção resolve já no boot: configuração errada derruba a subida.
      provide: CPF_VAULT,
      useFactory: (config: AppConfigService) => {
        const build = () =>
          createCpfVault({
            provider: config.getCpfVaultProvider(),
            isProduction: config.isProduction(),
            vaultKey: config.getCpfVaultKey(),
            kmsKeyId: config.getCpfKmsKeyId(),
            region: config.getAwsRegion()
          })
        return config.isProduction() ? build() : new LazyCpfVault(build)
      },
      inject: [AppConfigService]
    },
    { provide: 'CustomerRepository', useClass: CustomerTypeOrmRepository },
    {
      provide: 'CustomerPortfolioRepository',
      useClass: CustomerPortfolioTypeOrmRepository
    },
    { provide: 'CustomerPortfolioService', useClass: CustomerPortfolioService },
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ]
})
export class CustomerModule {}
