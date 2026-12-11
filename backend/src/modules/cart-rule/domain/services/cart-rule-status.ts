import { CartRuleStatus } from '@/modules/cart-rule/domain/cart-rule-status'

export interface CartRuleStatusInput {
  startsAt: Date
  endsAt: Date
  endedAt: Date | null
  maxUses: number | null
  usesConsumed: number
}

/**
 * ENDED: encerrada à mão ou passou do fim (fim exclusivo). SCHEDULED: ainda não
 * começou (início inclusivo). EXHAUSTED: ativa por data, com limite total já
 * consumido (o limite por cliente não esgota a regra). O resto é ACTIVE.
 *
 * A listagem filtra por esse mesmo estado em SQL (`cart-rule-admin.typeorm.repository`);
 * mudar uma regra aqui exige mudar lá (o teste de integração confere os dois).
 */
export function computeCartRuleStatus(
  r: CartRuleStatusInput,
  now: Date
): CartRuleStatus {
  if (r.endedAt !== null || r.endsAt.getTime() <= now.getTime())
    return CartRuleStatus.ENDED
  if (r.startsAt.getTime() > now.getTime()) return CartRuleStatus.SCHEDULED
  if (r.maxUses !== null && r.usesConsumed >= r.maxUses)
    return CartRuleStatus.EXHAUSTED
  return CartRuleStatus.ACTIVE
}
