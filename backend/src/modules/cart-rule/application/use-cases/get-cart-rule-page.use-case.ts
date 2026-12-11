import { Inject, Injectable } from '@nestjs/common'
import type {
  CartRulePageDto,
  CartRulePageQueryDto
} from '@/modules/cart-rule/application/dtos/cart-rule.dto'
import { toCartRuleDto } from '@/modules/cart-rule/application/mappers/cart-rule.mapper'
import {
  CART_RULE_ADMIN_REPOSITORY,
  type CartRuleAdminRepository
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'

@Injectable()
export class GetCartRulePageUseCase {
  constructor(
    @Inject(CART_RULE_ADMIN_REPOSITORY)
    private readonly rules: CartRuleAdminRepository
  ) {}

  async execute(
    query: CartRulePageQueryDto,
    now: Date = new Date()
  ): Promise<CartRulePageDto> {
    const page = query.page ?? 1
    const limit = query.limit ?? 20
    const { items, total } = await this.rules.findPage(
      {
        status: query.status,
        kind: query.kind,
        q: query.q?.trim() || undefined,
        page,
        limit
      },
      now
    )
    return {
      items: items.map((v) => toCartRuleDto(v, now)),
      total,
      page,
      limit
    }
  }
}
