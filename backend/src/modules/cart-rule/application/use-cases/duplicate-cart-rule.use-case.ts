import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
import type { CartRuleDraftDto } from '@/modules/cart-rule/application/dtos/cart-rule.dto'
import { toCartRuleDraft } from '@/modules/cart-rule/application/mappers/cart-rule.mapper'
import { CART_RULE_NAME_MAX } from '@/modules/cart-rule/application/services/cart-rule-input'
import {
  CART_RULE_ADMIN_REPOSITORY,
  type CartRuleAdminRepository
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'

const SUFFIX = ' (cópia)'

@Injectable()
export class DuplicateCartRuleUseCase {
  constructor(
    @Inject(CART_RULE_ADMIN_REPOSITORY)
    private readonly rules: CartRuleAdminRepository
  ) {}

  /**
   * Devolve o rascunho para o formulário (nada é gravado): mesmo tipo,
   * parâmetros, escopo e limites, nome com "(cópia)", código e datas vazios.
   */
  async execute(id: UUID): Promise<CartRuleDraftDto> {
    const view = await this.rules.findById(id)
    if (!view) throw new NotFoundException('Regra não encontrada.')
    return toCartRuleDraft(
      view,
      `${view.name.slice(0, CART_RULE_NAME_MAX - SUFFIX.length)}${SUFFIX}`
    )
  }
}
