import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import type { UUID } from 'crypto'
import {
  CATALOG_QUERY_REPOSITORY,
  type CatalogQueryRepository
} from '@/modules/catalog/domain/repositories/catalog-query.repository'
import type {
  CartRuleDto,
  CreateCartRuleDto
} from '@/modules/cart-rule/application/dtos/cart-rule.dto'
import { toCartRuleDto } from '@/modules/cart-rule/application/mappers/cart-rule.mapper'
import { normalizeRule } from '@/modules/cart-rule/application/services/cart-rule-input'
import {
  CART_RULE_ADMIN_REPOSITORY,
  type CartRuleAdminRepository
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'
import type { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

@Injectable()
export class CreateCartRuleUseCase {
  constructor(
    @Inject(CART_RULE_ADMIN_REPOSITORY)
    private readonly rules: CartRuleAdminRepository,
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly catalog: Pick<
      CatalogQueryRepository,
      'findPricesByModelIds'
    >
  ) {}

  async execute(
    user: UserPayload,
    dto: CreateCartRuleDto,
    now: Date = new Date()
  ): Promise<CartRuleDto> {
    const write = await normalizeRule(dto, {
      catalog: this.catalog,
      admin: this.rules
    })
    // Só na criação: uma regra nova já vencida nunca valeria. Editar o fim de
    // uma regra que começou para o passado segue permitido (é como o admin a
    // encerra sem o botão), então esta checagem não está em `normalizeRule`.
    if (write.endsAt.getTime() <= now.getTime())
      throw new BadRequestException('A data de fim precisa estar no futuro.')
    // código duplicado: 409 do próprio repositório (índice único em UPPER(code))
    const id = await this.rules.create({
      ...write,
      campaignId: (dto.campaignId ?? null) as UUID | null,
      createdBy: user.id
    })
    const view = await this.rules.findById(id)
    if (!view) throw new NotFoundException('Regra não encontrada.')
    return toCartRuleDto(view, now)
  }
}
