import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import type { UUID } from 'crypto'
import type { CartRuleDto } from '@/modules/cart-rule/application/dtos/cart-rule.dto'
import { toCartRuleDto } from '@/modules/cart-rule/application/mappers/cart-rule.mapper'
import { CartRuleStatus } from '@/modules/cart-rule/domain/cart-rule-status'
import {
  CART_RULE_ADMIN_REPOSITORY,
  type CartRuleAdminRepository
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'
import { computeCartRuleStatus } from '@/modules/cart-rule/domain/services/cart-rule-status'

@Injectable()
export class EndCartRuleUseCase {
  constructor(
    @Inject(CART_RULE_ADMIN_REPOSITORY)
    private readonly rules: CartRuleAdminRepository
  ) {}

  /** Encerra antes do prazo (grava `ended_at`); sai das cotações na hora. */
  async execute(id: UUID, now: Date = new Date()): Promise<CartRuleDto> {
    const view = await this.rules.findById(id)
    if (!view) throw new NotFoundException('Regra não encontrada.')
    if (computeCartRuleStatus(view, now) === CartRuleStatus.ENDED)
      throw new ConflictException('A regra já está encerrada.')
    // o UPDATE condicional do repositório decide a corrida (409 se alguém encerrou antes)
    await this.rules.end(id, now)
    const fresh = await this.rules.findById(id)
    if (!fresh) throw new NotFoundException('Regra não encontrada.')
    return toCartRuleDto(fresh, now)
  }
}
