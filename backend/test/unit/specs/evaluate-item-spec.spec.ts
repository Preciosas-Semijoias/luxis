import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'
import { evaluateItemSpec } from '@/modules/specs/domain/services/evaluate-item-spec'

const base = {
  agreedWeightG: 10 as number | null,
  agreedPlatingMilesimos: 3 as number | null,
  agreedBaseMetal: BaseMetal.BRASS as BaseMetal | null,
  tolerancePct: 5,
  effectiveAvgWeightG: null as number | null,
  declaredPlatingMilesimos: null as number | null,
  declaredBaseMetal: null as BaseMetal | null
}

describe('evaluateItemSpec', () => {
  it('sem nenhum dado registrado é NOT_CONFERRED, nunca WITHIN', () => {
    const r = evaluateItemSpec(base)
    expect(r.status).toBe('NOT_CONFERRED')
    expect(r.criteria).toEqual({
      weight: 'NO_DATA',
      plating: 'NO_DATA',
      metal: 'NO_DATA'
    })
    expect(r.weightDeviationPct).toBeNull()
  })

  it('peso exatamente em combinado x (1 - tol) é WITHIN', () => {
    const r = evaluateItemSpec({ ...base, effectiveAvgWeightG: 9.5 })
    expect(r.status).toBe('WITHIN')
    expect(r.criteria.weight).toBe('OK')
  })

  it('peso 0,001 g abaixo da fronteira é OUT', () => {
    const r = evaluateItemSpec({ ...base, effectiveAvgWeightG: 9.499 })
    expect(r.status).toBe('OUT')
    expect(r.criteria.weight).toBe('OUT')
  })

  it('peso maior que o combinado é WITHIN', () => {
    const r = evaluateItemSpec({ ...base, effectiveAvgWeightG: 12 })
    expect(r.status).toBe('WITHIN')
    expect(r.weightDeviationPct).toBe(20)
  })

  it('milésimos iguais WITHIN, menores OUT, maiores WITHIN', () => {
    expect(
      evaluateItemSpec({ ...base, declaredPlatingMilesimos: 3 }).criteria
        .plating
    ).toBe('OK')
    const out = evaluateItemSpec({ ...base, declaredPlatingMilesimos: 2.9 })
    expect(out.criteria.plating).toBe('OUT')
    expect(out.status).toBe('OUT')
    expect(
      evaluateItemSpec({ ...base, declaredPlatingMilesimos: 4 }).status
    ).toBe('WITHIN')
  })

  it('metal diferente é OUT; igual é OK', () => {
    const out = evaluateItemSpec({
      ...base,
      declaredBaseMetal: BaseMetal.ZAMAC
    })
    expect(out.criteria.metal).toBe('OUT')
    expect(out.status).toBe('OUT')
    expect(
      evaluateItemSpec({ ...base, declaredBaseMetal: BaseMetal.BRASS }).status
    ).toBe('WITHIN')
  })

  it('combinado ausente num critério dá NO_DATA e o item segue pelos demais', () => {
    const r = evaluateItemSpec({
      ...base,
      agreedWeightG: null,
      effectiveAvgWeightG: 1,
      declaredPlatingMilesimos: 3
    })
    expect(r.criteria.weight).toBe('NO_DATA')
    expect(r.criteria.plating).toBe('OK')
    expect(r.status).toBe('WITHIN')
  })

  it('combinado ausente em todos, mesmo com dados declarados, é NOT_CONFERRED', () => {
    const r = evaluateItemSpec({
      ...base,
      agreedWeightG: null,
      agreedPlatingMilesimos: null,
      agreedBaseMetal: null,
      effectiveAvgWeightG: 9,
      declaredPlatingMilesimos: 1,
      declaredBaseMetal: BaseMetal.STEEL
    })
    expect(r.status).toBe('NOT_CONFERRED')
  })

  it('OUT num critério prevalece sobre OK em outro', () => {
    const r = evaluateItemSpec({
      ...base,
      effectiveAvgWeightG: 10,
      declaredPlatingMilesimos: 1
    })
    expect(r.status).toBe('OUT')
  })

  it('weightDeviationPct = (efetivo - combinado)/combinado*100, 2 casas; null sem os dois', () => {
    expect(
      evaluateItemSpec({ ...base, effectiveAvgWeightG: 9.333 })
        .weightDeviationPct
    ).toBe(-6.67)
    expect(
      evaluateItemSpec({ ...base, effectiveAvgWeightG: null })
        .weightDeviationPct
    ).toBeNull()
    expect(
      evaluateItemSpec({ ...base, agreedWeightG: null, effectiveAvgWeightG: 9 })
        .weightDeviationPct
    ).toBeNull()
  })
})
