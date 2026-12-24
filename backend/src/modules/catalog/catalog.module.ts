import { CacheModule } from '@nestjs/cache-manager'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { GetRegionStockUseCase } from '@/modules/catalog/application/use-cases/get-region-stock.use-case'
import { GetCatalogItemUseCase } from '@/modules/catalog/application/use-cases/get-catalog-item.use-case'
import { ListCatalogBySlugsUseCase } from '@/modules/catalog/application/use-cases/list-catalog-by-slugs.use-case'
import { ListCatalogUseCase } from '@/modules/catalog/application/use-cases/list-catalog.use-case'
import { ListFeaturedCatalogUseCase } from '@/modules/catalog/application/use-cases/list-featured-catalog.use-case'
import { ListPublicCategoriesUseCase } from '@/modules/catalog/application/use-cases/list-public-categories.use-case'
import { CATALOG_QUERY_REPOSITORY } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { PublicCatalogRegionController } from '@/modules/catalog/presentation/public-catalog-region.controller'
import { PublicCatalogController } from '@/modules/catalog/presentation/public-catalog.controller'
import { PublicCategoriesController } from '@/modules/catalog/presentation/public-categories.controller'
import { CustomerAuthModule } from '@/modules/customer-auth/customer-auth.module'
import { PricingModule } from '@/modules/pricing/pricing.module'
import { boundedCacheStore } from '@/shared/infra/cache/bounded-cache-store'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'
import { CustomerTypeOrmRepository } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.repository'
import { SiteSettingsTypeOrmEntity } from '@/shared/infra/persistence/typeorm/site-settings/site-settings.typeorm.entity'
import { SiteSettingsTypeOrmRepository } from '@/shared/infra/persistence/typeorm/site-settings/site-settings.typeorm.repository'

@Module({
  imports: [
    // Cache em memória, TTL 60 s (ms), no máximo 200 respostas
    CacheModule.register({ ttl: 60_000, stores: [boundedCacheStore(200)] }),
    // promoção na vitrine (PRICING_SERVICE.resolveForCatalog)
    PricingModule,
    // guard da cliente (Cognito) do estoque na região
    CustomerAuthModule,
    TypeOrmModule.forFeature([CustomerTypeOrmEntity, SiteSettingsTypeOrmEntity])
  ],
  controllers: [
    PublicCatalogController,
    PublicCatalogRegionController,
    PublicCategoriesController
  ],
  providers: [
    ListCatalogUseCase,
    ListCatalogBySlugsUseCase,
    ListFeaturedCatalogUseCase,
    GetCatalogItemUseCase,
    ListPublicCategoriesUseCase,
    GetRegionStockUseCase,
    { provide: 'CustomerRepository', useClass: CustomerTypeOrmRepository },
    {
      provide: 'SiteSettingsRepository',
      useClass: SiteSettingsTypeOrmRepository
    },
    {
      provide: CATALOG_QUERY_REPOSITORY,
      useClass: CatalogTypeOrmQueryRepository
    }
  ],
  exports: [
    CATALOG_QUERY_REPOSITORY,
    ListCatalogUseCase,
    GetCatalogItemUseCase,
    ListPublicCategoriesUseCase
  ]
})
export class CatalogModule {}
