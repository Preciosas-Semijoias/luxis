import type { BatchItemSpecDto } from '@/api/model'

/** Item do lote de teste; sobrescreva só o que importa para o caso. */
export function batchItem(
  overrides: Partial<BatchItemSpecDto> = {}
): BatchItemSpecDto {
  return {
    modelId: 'm1',
    modelName: 'Anel Solitário',
    pieceCount: 4,
    agreedWeightG: 2.5,
    agreedPlatingMilesimos: 3,
    agreedBaseMetal: 'BRASS',
    tolerancePct: 5,
    measuredAvgWeightG: null,
    declaredPlatingMilesimos: null,
    declaredBaseMetal: null,
    reportRef: null,
    conferredAt: null,
    effectiveAvgWeightG: null,
    evaluation: {
      status: 'NOT_CONFERRED',
      weightDeviationPct: null,
      criteria: { weight: 'NO_DATA', plating: 'NO_DATA', metal: 'NO_DATA' }
    },
    ...overrides
  }
}

export const outOfSpecItem = batchItem({
  measuredAvgWeightG: 2.3,
  effectiveAvgWeightG: 2.3,
  declaredPlatingMilesimos: 3,
  reportRef: 'Laudo 7',
  conferredAt: '2026-12-01T10:00:00.000Z',
  evaluation: {
    status: 'OUT',
    weightDeviationPct: -8,
    criteria: { weight: 'OUT', plating: 'OK', metal: 'NO_DATA' }
  }
})

export const withinItem = batchItem({
  modelId: 'm2',
  modelName: 'Brinco Argola',
  measuredAvgWeightG: 2.5,
  effectiveAvgWeightG: 2.5,
  declaredPlatingMilesimos: 3,
  declaredBaseMetal: 'BRASS',
  conferredAt: '2026-12-01T10:00:00.000Z',
  evaluation: {
    status: 'WITHIN',
    weightDeviationPct: 0,
    criteria: { weight: 'OK', plating: 'OK', metal: 'OK' }
  }
})
