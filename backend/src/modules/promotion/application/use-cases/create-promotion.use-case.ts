import { Inject, Injectable } from '@nestjs/common'
import type { UUID } from 'crypto'
import { NotFoundException } from '@nestjs/common'
import {
  CATALOG_QUERY_REPOSITORY,
  type CatalogQueryRepository
} from '@/modules/catalog/domain/repositories/catalog-query.repository'
import type {
  CreatePromotionDto,
  PromotionDto
} from '@/modules/promotion/application/dtos/promotion.dto'
import { toPromotionDto } from '@/modules/promotion/application/mappers/promotion.mapper'
import {
  assertWindow,
  normalizeTargets
} from '@/modules/promotion/application/services/promotion-targets'
import {
  PROMOTION_ADMIN_REPOSITORY,
  type PromotionAdminRepository
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'
import type { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

@Injectable()
export class CreatePromotionUseCase {
  constructor(
    @Inject(PROMOTION_ADMIN_REPOSITORY)
    private readonly promotions: PromotionAdminRepository,
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly catalog: Pick<
      CatalogQueryRepository,
      'findPricesByModelIds'
    >
  ) {}

  async execute(
    user: UserPayload,
    dto: CreatePromotionDto,
    now: Date = new Date()
  ): Promise<PromotionDto> {
    assertWindow(dto.startsAt, dto.endsAt)
    const targets = await normalizeTargets(
      dto.kind,
      dto.targets,
      this.catalog,
      this.promotions
    )
    const id = await this.promotions.create({
      name: dto.name.trim(),
      kind: dto.kind,
      startsAt: dto.startsAt,
      endsAt: dto.endsAt,
      createdBy: user.id,
      campaignId: (dto.campaignId ?? null) as UUID | null,
      targets
    })
    const view = await this.promotions.findById(id)
    if (!view) throw new NotFoundException('Promoção não encontrada.')
    return toPromotionDto(view, now)
  }
}
