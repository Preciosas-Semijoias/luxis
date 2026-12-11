import { QueryFailedError } from 'typeorm'

/** `foreign_key_violation` do Postgres (SQLSTATE 23503). */
export const PG_FOREIGN_KEY_VIOLATION = '23503'

/**
 * Violação de FK num DELETE: a linha ganhou histórico entre a checagem e o
 * apagar (janela de corrida). Os casos de uso de exclusão a traduzem em 409.
 */
export function isForeignKeyViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false
  return (
    (error.driverError as { code?: string } | undefined)?.code ===
    PG_FOREIGN_KEY_VIOLATION
  )
}

/** Nome da constraint violada (`constraint` do driver), quando o Postgres informa. */
export function violatedConstraint(error: unknown): string | undefined {
  if (!(error instanceof QueryFailedError)) return undefined
  return (error.driverError as { constraint?: string } | undefined)?.constraint
}

/** FKs dos alvos de promoção para modelo e categoria. */
export const PROMOTION_TARGET_FKS = [
  'FK_promotion_targets_product_model',
  'FK_promotion_targets_category'
]

export const PROMOTION_TARGET_DELETE_MESSAGE =
  'Está em uso por uma promoção. Remova o alvo da promoção (ou apague a promoção) antes de excluir.'
