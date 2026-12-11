import { UnprocessableEntityException } from '@nestjs/common'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'

/** Limites das colunas: peso numeric(8,3), milésimos numeric(5,1), tolerância numeric(5,2). */
export const MAX_WEIGHT_G = 99999.999
export const MAX_MILESIMOS = 9999.9
export const MAX_TOLERANCE_PCT = 100

const decimalsOk = (value: number, places: number): boolean =>
  Math.abs(value * 10 ** places - Math.round(value * 10 ** places)) < 1e-6

function assertNumber(
  value: number | null | undefined,
  label: string,
  max: number,
  places: number
): void {
  if (value === null || value === undefined) return
  if (!Number.isFinite(value) || value < 0 || value > max) {
    throw new UnprocessableEntityException(
      `${label} deve estar entre 0 e ${max}.`
    )
  }
  if (!decimalsOk(value, places)) {
    throw new UnprocessableEntityException(
      `${label} aceita no máximo ${places} casa(s) decimal(is).`
    )
  }
}

export function assertWeightG(
  value: number | null | undefined,
  label = 'Peso'
): void {
  assertNumber(value, label, MAX_WEIGHT_G, 3)
}

export interface SpecValues {
  agreedWeightG?: number | null
  agreedPlatingMilesimos?: number | null
  agreedBaseMetal?: string | null
  weightTolerancePct?: number | null
  measuredAvgWeightG?: number | null
  declaredPlatingMilesimos?: number | null
  declaredBaseMetal?: string | null
}

function assertMetal(value: string | null | undefined, label: string): void {
  if (value === null || value === undefined) return
  if (!Object.values(BaseMetal).includes(value as BaseMetal)) {
    throw new UnprocessableEntityException(
      `${label} inválido. Use: ${Object.values(BaseMetal).join(', ')}.`
    )
  }
}

/** Valida os valores do combinado e da conferência (negativos, limites, casas, metal). */
export function assertSpecValues(values: SpecValues): void {
  assertWeightG(values.agreedWeightG, 'Peso combinado')
  assertWeightG(values.measuredAvgWeightG, 'Peso médio medido')
  assertNumber(
    values.agreedPlatingMilesimos,
    'Milésimos combinados',
    MAX_MILESIMOS,
    1
  )
  assertNumber(
    values.declaredPlatingMilesimos,
    'Milésimos declarados',
    MAX_MILESIMOS,
    1
  )
  assertNumber(
    values.weightTolerancePct,
    'Tolerância de peso',
    MAX_TOLERANCE_PCT,
    2
  )
  assertMetal(values.agreedBaseMetal, 'Metal-base combinado')
  assertMetal(values.declaredBaseMetal, 'Metal-base declarado')
}
