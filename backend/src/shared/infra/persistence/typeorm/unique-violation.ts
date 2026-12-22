import { QueryFailedError } from 'typeorm'

/** O banco recusou por causa da restrição de unicidade `constraint`? */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  if (!(error instanceof QueryFailedError)) return false
  const driver = error.driverError as { code?: string; constraint?: string }
  return driver?.code === '23505' && driver?.constraint === constraint
}
