import { FavoriteModule } from '@/modules/favorite/favorite.module'
import { CreateProductModelUseCase } from '@/modules/product-model/application/use-cases/create-product-model.use-case'
import { DeleteProductModelUseCase } from '@/modules/product-model/application/use-cases/delete-product-model.use-case'
import { GetAllProductModelUseCase } from '@/modules/product-model/application/use-cases/get-all/get-all-product-model.use-case'
import { GetOneProductModelUseCase } from '@/modules/product-model/application/use-cases/get-one-product-model.use-case'
import { GetModelPricesUseCase } from '@/modules/product-model/application/use-cases/get-model-prices.use-case'
import { ProductModelPriceTypeOrmQuery } from '@/shared/infra/persistence/typeorm/product-model/product-model-price.typeorm-query'
import { UpdateProductModelUseCase } from '@/modules/product-model/application/use-cases/update-product-model.use-case'
import { SetProductModelPublicationUseCase } from '@/modules/product-model/application/use-cases/set-product-model-publication.use-case'
import { SetProductModelFeaturedUseCase } from '@/modules/product-model/application/use-cases/set-product-model-featured.use-case'
import { SetProductModelSortOrderUseCase } from '@/modules/product-model/application/use-cases/set-product-model-sort-order.use-case'
import { ReplaceProductModelImagesUseCase } from '@/modules/product-model/application/use-cases/replace-product-model-images.use-case'
import { SetProductModelSlugUseCase } from '@/modules/product-model/application/use-cases/set-product-model-slug.use-case'
import { ProductModelController } from '@/modules/product-model/presentation/product-model.controller'
import { ProductModelTypeOrmRepository } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.repository'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ProductModelTypeOrmEntity } from '@/shared/infra/persistence/typeorm/product-model/product-model.typeorm.entity'
import { MediaModule } from '@/shared/infra/media/media.module'
import { GetAllProductModelStrategyFactory } from '@/modules/product-model/application/use-cases/get-all/strategies/get-all-product-model.strategy.factory'
import { GetAllProductModelAdminStrategy } from '@/modules/product-model/application/use-cases/get-all/strategies/get-all-product-model-admin.strategy'
import { GetAllProductModelResellerStrategy } from '@/modules/product-model/application/use-cases/get-all/strategies/get-all-product-model-reseller.strategy'
import { GetAllProductModelAssistantStrategy } from '@/modules/product-model/application/use-cases/get-all/strategies/get-all-product-model-assistant.strategy'
import { AppConfigService } from '@/shared/config/app-config.service'
import { AppModule } from '@/app.module'
import { forwardRef, Module } from '@nestjs/common'
import { PricingModule } from '@/modules/pricing/pricing.module'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
@Module({
  imports: [
    TypeOrmModule.forFeature([ProductModelTypeOrmEntity]),
    forwardRef(() => AppModule),
    MediaModule,
    FavoriteModule,
    PricingModule
  ],
  controllers: [ProductModelController],
  providers: [
    CustomLogger,
    AppConfigService,
    CreateProductModelUseCase,
    GetAllProductModelUseCase,
    GetOneProductModelUseCase,
    GetModelPricesUseCase,
    UpdateProductModelUseCase,
    DeleteProductModelUseCase,
    SetProductModelPublicationUseCase,
    SetProductModelFeaturedUseCase,
    SetProductModelSortOrderUseCase,
    ReplaceProductModelImagesUseCase,
    SetProductModelSlugUseCase,
    GetAllProductModelStrategyFactory,
    GetAllProductModelAdminStrategy,
    GetAllProductModelResellerStrategy,
    GetAllProductModelAssistantStrategy,
    {
      provide: 'ProductModelPriceQuery',
      useClass: ProductModelPriceTypeOrmQuery
    },
    {
      provide: 'ProductModelRepository',
      useClass: ProductModelTypeOrmRepository
    },
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ]
})
export class ProductModelModule {}
