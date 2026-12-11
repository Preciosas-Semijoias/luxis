import { PromotionStatus } from '@/modules/promotion/domain/promotion.types'

export interface StatusInput {
  startsAt: Date
  endsAt: Date
  endedAt: Date | null
  targets: { unitLimit: number | null; unitsConsumed: number }[]
}

/**
 * ENDED: encerrada à mão ou passou do fim (fim exclusivo). SCHEDULED: ainda não
 * começou (início inclusivo). EXHAUSTED: ativa por data, com todos os alvos
 * limitados e todos consumidos. O resto é ACTIVE.
 *
 * A listagem filtra por esse mesmo estado em SQL (`promotion-admin.typeorm.repository`);
 * mudar uma regra aqui exige mudar lá (o teste de integração confere os dois).
 */
export function computePromotionStatus(
  p: StatusInput,
  now: Date
): PromotionStatus {
  if (p.endedAt !== null || p.endsAt.getTime() <= now.getTime())
    return PromotionStatus.ENDED
  if (p.startsAt.getTime() > now.getTime()) return PromotionStatus.SCHEDULED
  const exhausted =
    p.targets.length > 0 &&
    p.targets.every(
      (t) => t.unitLimit !== null && t.unitsConsumed >= t.unitLimit
    )
  return exhausted ? PromotionStatus.EXHAUSTED : PromotionStatus.ACTIVE
}
