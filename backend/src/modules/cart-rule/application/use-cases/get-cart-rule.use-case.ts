import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
import type { CartRuleDto } from '@/modules/cart-rule/application/dtos/cart-rule.dto'
import { toCartRuleDto } from '@/modules/cart-rule/application/mappers/cart-rule.mapper'
import {
  CART_RULE_ADMIN_REPOSITORY,
  type CartRuleAdminRepository
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'

@Injectable()
export class GetCartRuleUseCase {
  constructor(
    @Inject(CART_RULE_ADMIN_REPOSITORY)
    private readonly rules: CartRuleAdminRepository
  ) {}

  async execute(id: UUID, now: Date = new Date()): Promise<CartRuleDto> {
    const view = await this.rules.findById(id)
    if (!view) throw new NotFoundException('Regra não encontrada.')
    return toCartRuleDto(view, now)
  }
}
