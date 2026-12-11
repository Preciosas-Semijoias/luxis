import { describe, expect, it } from 'vitest'
import type { ItemSpecEvaluationDto } from '@/api/model'
import {
  agreedChanged,
  criteriaRows,
  itemFormFrom,
  parseSpecNumber,
  skipReasonKey,
  validateItemSpec,
  validateModelSpec,
  validatePieceWeight,
  weightNeverFails,
  PLATING_LIMIT,
  WEIGHT_CONFIRM_G,
  WEIGHT_LIMIT,
  heaviestWeight,
  type ItemSpecForm
} from '@/lib/specs'

const emptyItemForm: ItemSpecForm = {
  agreedWeight: '',
  agreedPlating: '',
  agreedMetal: '',
  tolerance: '',
  measuredWeight: '',
  declaredPlating: '',
  declaredMetal: '',
  reportRef: ''
}

describe('parseSpecNumber (sem regra de milhar)', () => {
  const weight = WEIGHT_LIMIT
  it.each([
    ['2.357', 2.357],
    ['1.250', 1.25],
    ['12.500', 12.5],
    ['1.250,5', 1250.5],
    ['1250.5', 1250.5],
    ['2,357', 2.357],
    ['0,5', 0.5],
    ['300', 300]
  ])('lê %s como %s', (typed, value) => {
    expect(parseSpecNumber(typed, weight)).toEqual({ status: 'ok', value })
  })
  it('vazio é vazio', () => {
    expect(parseSpecNumber('  ', weight)).toEqual({ status: 'empty' })
  })
  it.each([
    '1.2.3',
    '1.250.300',
    '1,2,3',
    '1.25,5.5',
    'abc',
    '1.',
    ',5',
    '12.50,5'
  ])('recusa %s (ambíguo ou inválido)', (typed) => {
    expect(parseSpecNumber(typed, weight)).toEqual({ status: 'invalid' })
  })
  it('recusa negativo e excesso de casas', () => {
    expect(parseSpecNumber('-1', weight)).toEqual({ status: 'negative' })
    expect(parseSpecNumber('1,2345', weight)).toEqual({ status: 'decimals' })
    expect(parseSpecNumber('1.2345', weight)).toEqual({ status: 'decimals' })
    expect(parseSpecNumber('1,25', PLATING_LIMIT)).toEqual({
      status: 'decimals'
    })
    expect(parseSpecNumber('3,5', PLATING_LIMIT)).toEqual({
      status: 'ok',
      value: 3.5
    })
  })
  it('limite duro de 10 000 g; tolerância até 100', () => {
    expect(parseSpecNumber('10000', weight)).toEqual({
      status: 'ok',
      value: 10000
    })
    expect(parseSpecNumber('10.000,1', weight)).toEqual({ status: 'range' })
    expect(parseSpecNumber('100000', weight)).toEqual({ status: 'range' })
    expect(parseSpecNumber('101', { places: 2, max: 100 })).toEqual({
      status: 'range'
    })
    expect(parseSpecNumber('100', { places: 2, max: 100 })).toEqual({
      status: 'ok',
      value: 100
    })
  })
})

describe('heaviestWeight', () => {
  it('só aparece acima de 500 g por peça', () => {
    expect(WEIGHT_CONFIRM_G).toBe(500)
    expect(heaviestWeight(500, null, undefined)).toBeNull()
    expect(heaviestWeight(2.5, 750)).toBe(750)
    expect(heaviestWeight(900, 750)).toBe(900)
  })
})

describe('validateModelSpec (combinado)', () => {
  it('monta o dto: vazio limpa, tolerância vazia é omitida', () => {
    const result = validateModelSpec({
      weight: '1,250',
      plating: '',
      metal: 'BRASS',
      tolerance: ''
    })
    expect(result).toEqual({
      ok: true,
      dto: {
        agreedWeightG: 1.25,
        agreedPlatingMilesimos: null,
        agreedBaseMetal: 'BRASS'
      }
    })
  })
  it('valida peso (3 casas), milésimos (1 casa) e tolerância (0 a 100)', () => {
    const result = validateModelSpec({
      weight: '1,2345',
      plating: '3,25',
      metal: '',
      tolerance: '101'
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.weight?.code).toBe('decimals')
      expect(result.errors.plating?.code).toBe('decimals')
      expect(result.errors.tolerance?.code).toBe('range')
    }
    const negative = validateModelSpec({
      weight: '-2',
      plating: '',
      metal: '',
      tolerance: '-1'
    })
    expect(negative.ok).toBe(false)
    if (!negative.ok) {
      expect(negative.errors.weight?.code).toBe('negative')
      expect(negative.errors.tolerance?.code).toBe('negative')
    }
    expect(
      validateModelSpec({ weight: '', plating: '', metal: '', tolerance: '0' })
        .ok
    ).toBe(true)
  })
})

describe('validateItemSpec (conferência)', () => {
  it('manda todos os campos: vazio vira null e referência é aparada', () => {
    const result = validateItemSpec({
      ...emptyItemForm,
      agreedWeight: '1.250,5',
      measuredWeight: '1250.5',
      declaredPlating: '2,5',
      declaredMetal: 'ZAMAC',
      reportRef: '  Laudo 12  '
    })
    expect(result).toEqual({
      ok: true,
      dto: {
        agreedWeightG: 1250.5,
        agreedPlatingMilesimos: null,
        agreedBaseMetal: null,
        measuredAvgWeightG: 1250.5,
        declaredPlatingMilesimos: 2.5,
        declaredBaseMetal: 'ZAMAC',
        reportRef: 'Laudo 12'
      }
    })
  })
  it('acusa o campo errado', () => {
    const result = validateItemSpec({
      ...emptyItemForm,
      measuredWeight: '1,2345',
      declaredPlating: '-1'
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.measuredWeight?.code).toBe('decimals')
      expect(result.errors.declaredPlating?.code).toBe('negative')
    }
  })
})

describe('validatePieceWeight', () => {
  it('exige valor, 3 casas e sem negativo', () => {
    expect(validatePieceWeight('')).toEqual({
      ok: false,
      error: { code: 'required' }
    })
    expect(validatePieceWeight('2,357')).toEqual({ ok: true, value: 2.357 })
    expect(validatePieceWeight('2,3571').ok).toBe(false)
    expect(validatePieceWeight('-1').ok).toBe(false)
  })

  it('recusa 0 g (e 0,000): remover o peso é outra ação; 0,001 passa', () => {
    expect(validatePieceWeight('0')).toEqual({
      ok: false,
      error: { code: 'positive' }
    })
    expect(validatePieceWeight('0,000').ok).toBe(false)
    expect(validatePieceWeight('0,001')).toEqual({ ok: true, value: 0.001 })
  })
})

describe('weightNeverFails', () => {
  it('0 g combinado ou tolerância de 100% fazem o peso nunca reprovar', () => {
    expect(weightNeverFails(0, null)).toBe(true)
    expect(weightNeverFails(2.5, 100)).toBe(true)
    expect(weightNeverFails(2.5, 99.99)).toBe(false)
    expect(weightNeverFails(null, null)).toBe(false)
    expect(weightNeverFails(2.5, 5)).toBe(false)
  })
})

describe('itemFormFrom e agreedChanged', () => {
  const item = {
    agreedWeightG: 1.25,
    agreedPlatingMilesimos: 3,
    agreedBaseMetal: 'BRASS',
    tolerancePct: 5,
    measuredAvgWeightG: null,
    declaredPlatingMilesimos: null,
    declaredBaseMetal: null,
    reportRef: null
  } as never
  it('formata em pt-BR e detecta só mudança do combinado', () => {
    const form = itemFormFrom(item)
    expect(form.agreedWeight).toBe('1,25')
    expect(form.tolerance).toBe('5')
    expect(agreedChanged(form, item)).toBe(false)
    expect(agreedChanged({ ...form, measuredWeight: '9' }, item)).toBe(false)
    expect(agreedChanged({ ...form, agreedWeight: '1,3' }, item)).toBe(true)
    expect(agreedChanged({ ...form, agreedMetal: 'ZAMAC' }, item)).toBe(true)
    expect(agreedChanged({ ...form, tolerance: '6' }, item)).toBe(true)
  })
})

describe('criteriaRows e skipReasonKey', () => {
  it('lista peso, banho e metal com o estado de cada um', () => {
    const evaluation = {
      status: 'OUT',
      weightDeviationPct: -8,
      criteria: { weight: 'OUT', plating: 'OK', metal: 'NO_DATA' }
    } as ItemSpecEvaluationDto
    expect(criteriaRows(evaluation)).toEqual([
      { key: 'weight', state: 'OUT' },
      { key: 'plating', state: 'OK' },
      { key: 'metal', state: 'NO_DATA' }
    ])
  })
  it('motivo desconhecido não quebra', () => {
    expect(skipReasonKey('NOT_IN_STOCK')).toBe('NOT_IN_STOCK')
    expect(skipReasonKey('ALGO_NOVO')).toBe('UNKNOWN')
  })
})
