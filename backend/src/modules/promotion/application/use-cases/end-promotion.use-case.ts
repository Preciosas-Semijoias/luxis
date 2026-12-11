import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import type { UUID } from 'crypto'
import type { PromotionDto } from '@/modules/promotion/application/dtos/promotion.dto'
import { toPromotionDto } from '@/modules/promotion/application/mappers/promotion.mapper'
import { PromotionStatus } from '@/modules/promotion/domain/promotion.types'
import {
  PROMOTION_ADMIN_REPOSITORY,
  type PromotionAdminRepository
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'
import { computePromotionStatus } from '@/modules/promotion/domain/services/promotion-status'

@Injectable()
export class EndPromotionUseCase {
  constructor(
    @Inject(PROMOTION_ADMIN_REPOSITORY)
    private readonly promotions: PromotionAdminRepository
  ) {}

  /** Encerra antes do prazo (grava `ended_at`); sai da vitrine na hora. */
  async execute(id: UUID, now: Date = new Date()): Promise<PromotionDto> {
    const view = await this.promotions.findById(id)
    if (!view) throw new NotFoundException('Promoção não encontrada.')
    if (computePromotionStatus(view, now) === PromotionStatus.ENDED) {
      throw new ConflictException('A promoção já está encerrada.')
    }
    await this.promotions.end(id, now)
    const fresh = await this.promotions.findById(id)
    if (!fresh) throw new NotFoundException('Promoção não encontrada.')
    return toPromotionDto(fresh, now)
  }
}
