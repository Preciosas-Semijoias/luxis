import { UUID } from 'crypto'
import { PromotionKind } from '@/modules/promotion/domain/promotion.types'

/** Promoção de/por: vigência `[startsAt, endsAt)`; `endedAt` = encerrada à mão. */
export class Promotion {
  constructor(
    public readonly id: UUID,
    public readonly name: string,
    public readonly kind: PromotionKind,
    public readonly startsAt: Date,
    public readonly endsAt: Date,
    public readonly endedAt: Date | null,
    public readonly createdBy: UUID,
    public readonly createdAt: Date
  ) {}
}
