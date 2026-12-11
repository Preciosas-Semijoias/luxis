import { UnprocessableEntityException } from '@nestjs/common'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'

export interface ResolutionInput {
  outcome: QualityOutcome
  rebathCost?: number | null
  refundAmount?: number | null
}

/** Valores já normalizados, prontos para gravar. */
export interface NormalizedResolution {
  outcome: QualityOutcome
  rebathCost: number
  refundAmount: number | null
}

/** Maior valor de numeric(10,2): acima disso o INSERT estoura (500). */
export const MAX_MONEY = 99999999.99

const round2 = (value: number): number => Math.round(value * 100) / 100

const isMoney = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/**
 * Valida e normaliza o desfecho de um item. `rebathCost` (≥ 0, padrão 0) só vale
 * para REBATHED; `refundAmount` é obrigatório para REFUNDED, ≥ 0 e, quando se
 * conhece o custo da peça (`unitCost`), ≤ `unitCost`. Campos que não pertencem
 * ao desfecho escolhido são descartados.
 */
export function normalizeResolution(
  input: ResolutionInput,
  unitCost?: number
): NormalizedResolution {
  if (!Object.values(QualityOutcome).includes(input.outcome)) {
    throw new UnprocessableEntityException('Desfecho inválido')
  }
  if (input.rebathCost != null) {
    if (!isMoney(input.rebathCost) || input.rebathCost < 0) {
      throw new UnprocessableEntityException(
        'O custo do rebanho não pode ser negativo'
      )
    }
    if (input.rebathCost > MAX_MONEY) {
      throw new UnprocessableEntityException(
        'O custo do rebanho passa do valor máximo aceito (99.999.999,99)'
      )
    }
  }
  if (input.refundAmount != null) {
    if (!isMoney(input.refundAmount) || input.refundAmount < 0) {
      throw new UnprocessableEntityException(
        'O valor do reembolso não pode ser negativo'
      )
    }
    if (input.refundAmount > MAX_MONEY) {
      throw new UnprocessableEntityException(
        'O valor do reembolso passa do valor máximo aceito (99.999.999,99)'
      )
    }
  }
  if (input.outcome === QualityOutcome.REFUNDED) {
    if (input.refundAmount == null) {
      throw new UnprocessableEntityException(
        'Informe o valor do reembolso (pode ser 0)'
      )
    }
    if (unitCost !== undefined && input.refundAmount > unitCost) {
      throw new UnprocessableEntityException(
        `O reembolso (${input.refundAmount}) não pode ser maior que o custo da peça (${unitCost})`
      )
    }
  }
  return {
    outcome: input.outcome,
    rebathCost:
      input.outcome === QualityOutcome.REBATHED
        ? round2(input.rebathCost ?? 0)
        : 0,
    refundAmount:
      input.outcome === QualityOutcome.REFUNDED
        ? round2(input.refundAmount as number)
        : null
  }
}
