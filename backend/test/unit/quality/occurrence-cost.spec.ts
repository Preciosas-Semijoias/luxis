import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { occurrenceCost } from '@/modules/quality/domain/services/occurrence-cost'

const base = {
  outcome: null,
  status: OccurrenceStatus.CLOSED,
  unitCost: 100,
  rebathCost: 0,
  refundAmount: null
}

describe('occurrenceCost', () => {
  it('rebanho com custo = rebath_cost', () => {
    expect(
      occurrenceCost({
        ...base,
        outcome: QualityOutcome.REBATHED,
        rebathCost: 12.5
      })
    ).toBe(12.5)
  })
  it('rebanho sem custo = 0', () => {
    expect(occurrenceCost({ ...base, outcome: QualityOutcome.REBATHED })).toBe(
      0
    )
  })
  it('troca = 0', () => {
    expect(occurrenceCost({ ...base, outcome: QualityOutcome.EXCHANGED })).toBe(
      0
    )
  })
  it('reembolso total = 0', () => {
    expect(
      occurrenceCost({
        ...base,
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 100
      })
    ).toBe(0)
  })
  it('reembolso parcial = custo - reembolso', () => {
    expect(
      occurrenceCost({
        ...base,
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 60.1
      })
    ).toBe(39.9)
  })
  it('perda = custo da peça', () => {
    expect(
      occurrenceCost({ ...base, outcome: QualityOutcome.UNRESOLVED_LOSS })
    ).toBe(100)
  })
  it('pendente e cancelada = 0', () => {
    expect(occurrenceCost({ ...base, status: OccurrenceStatus.OPEN })).toBe(0)
    expect(
      occurrenceCost({
        ...base,
        status: OccurrenceStatus.CANCELLED,
        outcome: QualityOutcome.UNRESOLVED_LOSS
      })
    ).toBe(0)
  })
  it('OPEN com desfecho preenchido (dado inconsistente) = 0', () => {
    expect(
      occurrenceCost({
        ...base,
        status: OccurrenceStatus.OPEN,
        outcome: QualityOutcome.UNRESOLVED_LOSS
      })
    ).toBe(0)
  })
  it('fechada sem desfecho = 0', () => {
    expect(occurrenceCost({ ...base, outcome: null })).toBe(0)
  })
  it('reembolso nulo (dado inconsistente): nada foi reembolsado = custo inteiro', () => {
    expect(
      occurrenceCost({
        ...base,
        outcome: QualityOutcome.REFUNDED,
        refundAmount: null
      })
    ).toBe(100)
  })
  it('reembolso maior que o custo nunca gera custo negativo', () => {
    expect(
      occurrenceCost({
        ...base,
        outcome: QualityOutcome.REFUNDED,
        refundAmount: 130
      })
    ).toBe(0)
  })
  it('reembolso negativo (dado inconsistente) não aumenta o custo além da peça', () => {
    expect(
      occurrenceCost({
        ...base,
        outcome: QualityOutcome.REFUNDED,
        refundAmount: -5
      })
    ).toBe(100)
  })
  it('arredonda a centavos', () => {
    expect(
      occurrenceCost({
        ...base,
        unitCost: 10.005,
        outcome: QualityOutcome.UNRESOLVED_LOSS
      })
    ).toBe(10.01)
    expect(
      occurrenceCost({
        ...base,
        outcome: QualityOutcome.REBATHED,
        rebathCost: 0.1 + 0.2
      })
    ).toBe(0.3)
  })
})
