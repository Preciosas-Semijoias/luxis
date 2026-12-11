import { summarizeConference } from '@/modules/specs/application/use-cases/summarize-conference'
import { BatchItemSpecRow } from '@/modules/specs/domain/repositories/batch-item-spec.repository'

const row = (
  effectiveAvgWeightG: number,
  pieceCount = 10
): BatchItemSpecRow => ({
  modelId: 'm' as never,
  modelName: 'Anel',
  pieceCount,
  agreedWeightG: 2,
  agreedPlatingMilesimos: null,
  agreedBaseMetal: null,
  tolerancePct: 50,
  measuredAvgWeightG: effectiveAvgWeightG,
  declaredPlatingMilesimos: null,
  declaredBaseMetal: null,
  reportRef: null,
  conferredAt: new Date('2026-12-01T00:00:00Z'),
  effectiveAvgWeightG
})

describe('summarizeConference: desvio com sinal e em módulo', () => {
  it('+5% e -5% se anulam no desvio com sinal, mas não no desvio absoluto médio', () => {
    const s = summarizeConference([row(2.1), row(1.9)])
    expect(s.avgWeightDeviationPct).toBe(0)
    expect(s.avgAbsWeightDeviationPct).toBe(5)
  })

  it('pondera o módulo pelas peças contáveis', () => {
    // +10% com 30 peças e -4% com 10 peças: (10*30 + 4*10) / 40 = 8,5
    const s = summarizeConference([row(2.2, 30), row(1.92, 10)])
    expect(s.avgAbsWeightDeviationPct).toBe(8.5)
    expect(s.avgWeightDeviationPct).toBe(6.5)
  })

  it('sem item com peso: null nos dois', () => {
    const s = summarizeConference([])
    expect(s.avgAbsWeightDeviationPct).toBeNull()
    expect(s.avgWeightDeviationPct).toBeNull()
  })
})
