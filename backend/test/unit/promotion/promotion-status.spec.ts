import { computePromotionStatus } from '@/modules/promotion/domain/services/promotion-status'
import { PromotionStatus } from '@/modules/promotion/domain/promotion.types'
import { at, NOW } from './promotion-fakes'

const base = {
  startsAt: at(-1),
  endsAt: at(1),
  endedAt: null as Date | null,
  targets: [{ unitLimit: null as number | null, unitsConsumed: 0 }]
}

describe('computePromotionStatus', () => {
  it('antes do início: SCHEDULED', () => {
    expect(
      computePromotionStatus({ ...base, startsAt: at(1), endsAt: at(5) }, NOW)
    ).toBe(PromotionStatus.SCHEDULED)
  })

  it('início inclusivo, fim exclusivo', () => {
    expect(computePromotionStatus({ ...base, startsAt: NOW }, NOW)).toBe(
      PromotionStatus.ACTIVE
    )
    expect(computePromotionStatus({ ...base, endsAt: NOW }, NOW)).toBe(
      PromotionStatus.ENDED
    )
  })

  it('encerrada à mão: ENDED mesmo dentro da janela', () => {
    expect(computePromotionStatus({ ...base, endedAt: at(-0.5) }, NOW)).toBe(
      PromotionStatus.ENDED
    )
  })

  it('EXHAUSTED só quando todos os alvos têm limite e todos foram consumidos', () => {
    const t = (unitLimit: number | null, unitsConsumed: number) => ({
      unitLimit,
      unitsConsumed
    })
    expect(
      computePromotionStatus({ ...base, targets: [t(5, 5), t(2, 2)] }, NOW)
    ).toBe(PromotionStatus.EXHAUSTED)
    expect(
      computePromotionStatus({ ...base, targets: [t(5, 5), t(2, 1)] }, NOW)
    ).toBe(PromotionStatus.ACTIVE)
    expect(
      computePromotionStatus({ ...base, targets: [t(5, 5), t(null, 0)] }, NOW)
    ).toBe(PromotionStatus.ACTIVE)
  })

  it('esgotada que acabou por tempo ou à mão é ENDED; agendada esgotada é SCHEDULED', () => {
    const full = [{ unitLimit: 1, unitsConsumed: 1 }]
    expect(
      computePromotionStatus({ ...base, targets: full, endsAt: at(-0.1) }, NOW)
    ).toBe(PromotionStatus.ENDED)
    expect(
      computePromotionStatus(
        { ...base, targets: full, startsAt: at(2), endsAt: at(4) },
        NOW
      )
    ).toBe(PromotionStatus.SCHEDULED)
  })
})
