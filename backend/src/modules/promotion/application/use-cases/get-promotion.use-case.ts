import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
import type { PromotionDto } from '@/modules/promotion/application/dtos/promotion.dto'
import { toPromotionDto } from '@/modules/promotion/application/mappers/promotion.mapper'
import {
  PROMOTION_ADMIN_REPOSITORY,
  type PromotionAdminRepository
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'

@Injectable()
export class GetPromotionUseCase {
  constructor(
    @Inject(PROMOTION_ADMIN_REPOSITORY)
    private readonly promotions: PromotionAdminRepository
  ) {}

  async execute(id: UUID, now: Date = new Date()): Promise<PromotionDto> {
    const view = await this.promotions.findById(id)
    if (!view) throw new NotFoundException('Promoção não encontrada.')
    return toPromotionDto(view, now)
  }
}
