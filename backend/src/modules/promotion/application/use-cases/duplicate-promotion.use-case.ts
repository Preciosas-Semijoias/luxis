import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
import {
  PROMOTION_NAME_MAX,
  type PromotionDraftDto
} from '@/modules/promotion/application/dtos/promotion.dto'
import {
  PROMOTION_ADMIN_REPOSITORY,
  type PromotionAdminRepository
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'

const SUFFIX = ' (cópia)'

@Injectable()
export class DuplicatePromotionUseCase {
  constructor(
    @Inject(PROMOTION_ADMIN_REPOSITORY)
    private readonly promotions: PromotionAdminRepository
  ) {}

  /**
   * Devolve o rascunho para o formulário (nada é gravado): mesmo tipo, alvos,
   * valores e limites, nome com "(cópia)" e as datas vazias para preencher.
   */
  async execute(id: UUID): Promise<PromotionDraftDto> {
    const view = await this.promotions.findById(id)
    if (!view) throw new NotFoundException('Promoção não encontrada.')
    return {
      name: `${view.name.slice(0, PROMOTION_NAME_MAX - SUFFIX.length)}${SUFFIX}`,
      kind: view.kind,
      startsAt: null,
      endsAt: null,
      targets: view.targets.map((t) => ({
        productModelId: t.productModelId,
        categoryId: t.categoryId,
        value: Number(t.value).toFixed(2),
        unitLimit: t.unitLimit
      }))
    }
  }
}
