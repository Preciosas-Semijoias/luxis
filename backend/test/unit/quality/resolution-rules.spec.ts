import { UnprocessableEntityException } from '@nestjs/common'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { normalizeResolution } from '@/modules/quality/domain/services/resolution-rules'

describe('normalizeResolution', () => {
  it('REBATHED: custo padrão 0, descarta reembolso', () => {
    expect(
      normalizeResolution({ outcome: QualityOutcome.REBATHED, refundAmount: 5 })
    ).toEqual({ outcome: 'REBATHED', rebathCost: 0, refundAmount: null })
    expect(
      normalizeResolution({
        outcome: QualityOutcome.REBATHED,
        rebathCost: 3.456
      }).rebathCost
    ).toBe(3.46)
  })

  it('REFUNDED exige valor, aceita 0 e o teto do custo', () => {
    const refund = (refundAmount?: number, unitCost?: number) =>
      normalizeResolution(
        { outcome: QualityOutcome.REFUNDED, refundAmount },
        unitCost
      )
    expect(() => refund(undefined)).toThrow(UnprocessableEntityException)
    expect(() => refund(-0.01)).toThrow(UnprocessableEntityException)
    expect(() => refund(10.01, 10)).toThrow(UnprocessableEntityException)
    expect(refund(0, 10).refundAmount).toBe(0)
    expect(refund(10, 10).refundAmount).toBe(10)
    expect(refund(999).refundAmount).toBe(999) // teto só com o custo conhecido
  })

  it('recusa negativos e valores não numéricos em qualquer desfecho', () => {
    for (const outcome of Object.values(QualityOutcome)) {
      expect(() => normalizeResolution({ outcome, rebathCost: -1 })).toThrow(
        UnprocessableEntityException
      )
      expect(() =>
        normalizeResolution({ outcome, rebathCost: Number.NaN })
      ).toThrow(UnprocessableEntityException)
    }
    expect(() =>
      normalizeResolution({ outcome: 'X' as QualityOutcome })
    ).toThrow(UnprocessableEntityException)
  })
})

describe('normalizeResolution: teto da coluna numeric(10,2)', () => {
  it('rebathCost acima de 99.999.999,99 é 422 (chamada direta, sem passar pelo DTO)', () => {
    expect(() =>
      normalizeResolution({
        outcome: QualityOutcome.REBATHED,
        rebathCost: 100000000
      })
    ).toThrow(UnprocessableEntityException)
  })
  it('refundAmount acima do teto é 422 mesmo sem o custo da peça', () => {
    expect(() =>
      normalizeResolution({
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 100000000
      })
    ).toThrow(UnprocessableEntityException)
  })
})
