import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'

/** Folga numérica (g) para comparar pesos de 3 casas sem reprovar por arredondamento. */
export const WEIGHT_EPSILON_G = 0.0005
/** Folga numérica para comparar milésimos de 1 casa. */
export const PLATING_EPSILON = 0.0005

export type Criterion = 'OK' | 'OUT' | 'NO_DATA'
export type ItemSpecStatus = 'WITHIN' | 'OUT' | 'NOT_CONFERRED'

export interface EvaluateItemSpecInput {
  agreedWeightG: number | null
  agreedPlatingMilesimos: number | null
  agreedBaseMetal: BaseMetal | null
  tolerancePct: number
  effectiveAvgWeightG: number | null
  declaredPlatingMilesimos: number | null
  declaredBaseMetal: BaseMetal | null
}

export interface EvaluateItemSpecResult {
  status: ItemSpecStatus
  criteria: { weight: Criterion; plating: Criterion; metal: Criterion }
  weightDeviationPct: number | null
}

/**
 * Avalia a conferência de um item de lote contra o combinado. Pura, sem I/O.
 * Critério sem dado (ou sem combinado) é NO_DATA e não reprova nem aprova;
 * todos NO_DATA = NOT_CONFERRED. Peso maior que o combinado nunca reprova.
 */
export function evaluateItemSpec(
  input: EvaluateItemSpecInput
): EvaluateItemSpecResult {
  const {
    agreedWeightG,
    agreedPlatingMilesimos,
    agreedBaseMetal,
    tolerancePct,
    effectiveAvgWeightG,
    declaredPlatingMilesimos,
    declaredBaseMetal
  } = input

  const hasWeight = agreedWeightG !== null && effectiveAvgWeightG !== null
  const weight: Criterion = hasWeight
    ? effectiveAvgWeightG >=
      agreedWeightG * (1 - tolerancePct / 100) - WEIGHT_EPSILON_G
      ? 'OK'
      : 'OUT'
    : 'NO_DATA'

  const plating: Criterion =
    agreedPlatingMilesimos !== null && declaredPlatingMilesimos !== null
      ? declaredPlatingMilesimos >= agreedPlatingMilesimos - PLATING_EPSILON
        ? 'OK'
        : 'OUT'
      : 'NO_DATA'

  const metal: Criterion =
    agreedBaseMetal !== null && declaredBaseMetal !== null
      ? declaredBaseMetal === agreedBaseMetal
        ? 'OK'
        : 'OUT'
      : 'NO_DATA'

  const all = [weight, plating, metal]
  const status: ItemSpecStatus = all.includes('OUT')
    ? 'OUT'
    : all.includes('OK')
      ? 'WITHIN'
      : 'NOT_CONFERRED'

  const weightDeviationPct =
    hasWeight && agreedWeightG !== 0
      ? Math.round(
          ((effectiveAvgWeightG - agreedWeightG) / agreedWeightG) * 100 * 100
        ) / 100
      : null

  return { status, criteria: { weight, plating, metal }, weightDeviationPct }
}
