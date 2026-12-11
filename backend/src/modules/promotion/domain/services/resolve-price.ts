import type { UUID } from 'crypto'
import {
  PromotionKind,
  type PriceResolution,
  type PromotionCandidate
} from '@/modules/promotion/domain/promotion.types'
import { remainingUnits } from '@/shared/infra/persistence/typeorm/usage-limit'

/** "240.00" -> 24000 (centavos inteiros, sem float). */
function toCents(value: string): number {
  const [int, frac = ''] = value.trim().split('.')
  return Number(int) * 100 + Number(`${frac}00`.slice(0, 2))
}

function fromCents(cents: number): string {
  const int = Math.floor(cents / 100)
  return `${int}.${String(cents % 100).padStart(2, '0')}`
}

/** "33.33" -> 3333 (centésimos de ponto percentual). */
function toBasisPoints(value: string): number {
  return toCents(value)
}

function finalCents(c: PromotionCandidate, baseCents: number): number {
  if (c.kind === PromotionKind.FIXED_PRICE) return toCents(c.value)
  // desconto arredondado para baixo
  const discount = Math.floor((baseCents * toBasisPoints(c.value)) / 10000)
  return baseCents - discount
}

export function resolvePrice(input: {
  modelId: UUID
  categoryId: UUID
  basePrice: string
  candidates: PromotionCandidate[]
  now: Date
}): PriceResolution {
  const { modelId, categoryId, basePrice, candidates, now } = input
  const baseCents = toCents(basePrice)
  const t = now.getTime()

  let best: {
    c: PromotionCandidate
    cents: number
    remaining: number | null
  } | null = null
  for (const c of candidates) {
    if (t < c.startsAt.getTime() || t >= c.endsAt.getTime()) continue
    if (c.productModelId !== null && c.productModelId !== modelId) continue
    if (c.categoryId !== null && c.categoryId !== categoryId) continue
    const remaining = remainingUnits(c.unitLimit, c.unitsConsumed, c.reserved)
    if (remaining === 0) continue
    const cents = finalCents(c, baseCents)
    if (cents <= 0 || cents >= baseCents) continue
    if (
      !best ||
      cents < best.cents ||
      (cents === best.cents &&
        c.createdAt.getTime() < best.c.createdAt.getTime())
    ) {
      best = { c, cents, remaining }
    }
  }

  if (!best) {
    return {
      unitPrice: basePrice,
      basePrice,
      promotionId: null,
      targetId: null,
      endsAt: null,
      remaining: null
    }
  }
  return {
    unitPrice: fromCents(best.cents),
    basePrice,
    promotionId: best.c.promotionId,
    targetId: best.c.targetId,
    endsAt: best.c.endsAt,
    remaining: best.remaining
  }
}
