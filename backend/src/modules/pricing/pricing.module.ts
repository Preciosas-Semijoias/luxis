import { Module } from '@nestjs/common'
import { CartRuleModule } from '@/modules/cart-rule/cart-rule.module'
import { CATALOG_QUERY_REPOSITORY } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { CatalogTypeOrmQueryRepository } from '@/modules/catalog/infrastructure/catalog.typeorm-query.repository'
import { PromotionModule } from '@/modules/promotion/promotion.module'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'

@Module({
  imports: [PromotionModule, CartRuleModule],
  providers: [
    { provide: PRICING_SERVICE, useClass: PricingService },
    // leitura de preço/visibilidade: a mesma implementação do catálogo. Provida
    // aqui (e não importando o CatalogModule) porque o catálogo usa o preço
    // da vitrine e o import viraria um ciclo.
    {
      provide: CATALOG_QUERY_REPOSITORY,
      useClass: CatalogTypeOrmQueryRepository
    }
  ],
  exports: [PRICING_SERVICE]
})
export class PricingModule {}
