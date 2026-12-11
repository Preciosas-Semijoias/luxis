import type {
  PromotionDto,
  PromotionTargetDto
} from '@/modules/promotion/application/dtos/promotion.dto'
import type {
  PromotionTargetView,
  PromotionView
} from '@/modules/promotion/domain/repositories/promotion-admin.repository'
import { computePromotionStatus } from '@/modules/promotion/domain/services/promotion-status'
import { remainingUnits } from '@/shared/infra/persistence/typeorm/usage-limit'

const toTarget = (t: PromotionTargetView): PromotionTargetDto => ({
  id: t.id,
  productModelId: t.productModelId,
  productModelName: t.productModelName,
  categoryId: t.categoryId,
  categoryName: t.categoryName,
  basePrice: t.basePrice,
  value: Number(t.value).toFixed(2),
  unitLimit: t.unitLimit,
  consumed: t.unitsConsumed,
  reserved: t.reserved,
  remaining: remainingUnits(t.unitLimit, t.unitsConsumed, t.reserved)
})

export const toPromotionDto = (v: PromotionView, now: Date): PromotionDto => ({
  id: v.id,
  name: v.name,
  kind: v.kind,
  status: computePromotionStatus(v, now),
  startsAt: v.startsAt,
  endsAt: v.endsAt,
  endedAt: v.endedAt,
  createdAt: v.createdAt,
  campaignId: v.campaignId,
  campaignName: v.campaignName,
  targets: v.targets.map(toTarget)
})
