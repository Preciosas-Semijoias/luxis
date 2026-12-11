import { Module } from '@nestjs/common'
import { CART_RULE_REPOSITORY } from '@/modules/cart-rule/domain/repositories/cart-rule.repository'
import { CartRuleTypeOrmRepository } from '@/modules/cart-rule/infra/cart-rule.typeorm.repository'

/** Regras de carrinho: leitura/consumo para o preço. Não importa o PricingModule (evita ciclo). */
@Module({
  providers: [
    { provide: CART_RULE_REPOSITORY, useClass: CartRuleTypeOrmRepository }
  ],
  exports: [CART_RULE_REPOSITORY]
})
export class CartRuleModule {}
