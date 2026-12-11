import { forwardRef, Module } from '@nestjs/common'
import { AppModule } from '@/app.module'
import { CATALOG_QUERY_REPOSITORY } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { CreatePromotionUseCase } from '@/modules/promotion/application/use-cases/create-promotion.use-case'
import { DuplicatePromotionUseCase } from '@/modules/promotion/application/use-cases/duplicate-promotion.use-case'
import { EndPromotionUseCase } from '@/modules/promotion/application/use-cases/end-promotion.use-case'
import { GetPromotionPageUseCase } from '@/modules/promotion/application/use-cases/get-promotion-page.use-case'
import { GetPromotionUseCase } from '@/modules/promotion/application/use-cases/get-promotion.use-case'
import { UpdatePromotionUseCase } from '@/modules/promotion/application/use-cases/update-promotion.use-case'
import { PROMOTION_ADMIN_REPOSITORY } from '@/modules/promotion/domain/repositories/promotion-admin.repository'
import { PROMOTION_REPOSITORY } from '@/modules/promotion/domain/repositories/promotion.repository'
import { PromotionAdminTypeOrmRepository } from '@/modules/promotion/infra/promotion-admin.typeorm.repository'
import { PromotionTypeOrmRepository } from '@/modules/promotion/infra/promotion.typeorm.repository'
import { PromotionController } from '@/modules/promotion/presentation/promotion.controller'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'

/** Promoções por peça: leitura para o preço (`PROMOTION_REPOSITORY`) e API da administração. */
@Module({
  imports: [forwardRef(() => AppModule)],
  controllers: [PromotionController],
  providers: [
    CreatePromotionUseCase,
    UpdatePromotionUseCase,
    EndPromotionUseCase,
    DuplicatePromotionUseCase,
    GetPromotionPageUseCase,
    GetPromotionUseCase,
    { provide: PROMOTION_REPOSITORY, useClass: PromotionTypeOrmRepository },
    {
      provide: PROMOTION_ADMIN_REPOSITORY,
      useClass: PromotionAdminTypeOrmRepository
    },
    // preço base e existência do modelo: a mesma implementação do catálogo
    {
      provide: CATALOG_QUERY_REPOSITORY,
      useClass: CatalogTypeOrmQueryRepository
    },
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ],
  exports: [PROMOTION_REPOSITORY]
})
export class PromotionModule {}
