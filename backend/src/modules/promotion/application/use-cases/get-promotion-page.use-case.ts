import { Inject, Injectable } from '@nestjs/common'
import type {
  PromotionPageDto,
  PromotionPageQueryDto
} from '@/modules/promotion/application/dtos/promotion.dto'
import { toPromotionDto } from '@/modules/promotion/application/mappers/promotion.mapper'
import {
  PROMOTION_ADMIN_REPOSITORY,
  type PromotionAdminRepository
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'

@Injectable()
export class GetPromotionPageUseCase {
  constructor(
    @Inject(PROMOTION_ADMIN_REPOSITORY)
    private readonly promotions: PromotionAdminRepository
  ) {}

  async execute(
    query: PromotionPageQueryDto,
    now: Date = new Date()
  ): Promise<PromotionPageDto> {
    const page = query.page ?? 1
    const limit = query.limit ?? 20
    const { items, total } = await this.promotions.findPage(
      {
        status: query.status,
        q: query.q?.trim() || undefined,
        page,
        limit
      },
      now
    )
    return {
      items: items.map((v) => toPromotionDto(v, now)),
      total,
      page,
      limit
    }
  }
}
