import { forwardRef, Module } from '@nestjs/common'
import { AppModule } from '@/app.module'
import { CreateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/create-cart-rule.use-case'
import { DuplicateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/duplicate-cart-rule.use-case'
import { EndCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/end-cart-rule.use-case'
import { GetCartRulePageUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-rule-page.use-case'
import { GetCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/get-cart-rule.use-case'
import { UpdateCartRuleUseCase } from '@/modules/cart-rule/application/use-cases/update-cart-rule.use-case'
import { CART_RULE_ADMIN_REPOSITORY } from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'
import { CartRuleAdminTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule-admin.typeorm.repository'
import { CartRuleAdminController } from '@/modules/cart-rule/presentation/cart-rule-admin.controller'
import { CATALOG_QUERY_REPOSITORY } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'

/** API da administração de regras de carrinho e cupons (`/cart-rules`). */
@Module({
  imports: [forwardRef(() => AppModule)],
  controllers: [CartRuleAdminController],
  providers: [
    CreateCartRuleUseCase,
    UpdateCartRuleUseCase,
    EndCartRuleUseCase,
    DuplicateCartRuleUseCase,
    GetCartRulePageUseCase,
    GetCartRuleUseCase,
    {
      provide: CART_RULE_ADMIN_REPOSITORY,
      useClass: CartRuleAdminTypeOrmRepository
    },
    // preço e existência do modelo: a mesma implementação do catálogo
    {
      provide: CATALOG_QUERY_REPOSITORY,
      useClass: CatalogTypeOrmQueryRepository
    },
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ]
})
export class CartRuleAdminModule {}
