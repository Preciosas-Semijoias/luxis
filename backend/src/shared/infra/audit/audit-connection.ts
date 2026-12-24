import type { DataSource } from 'typeorm'
import { auditContext } from '@/shared/infra/audit/audit-context'

type Release = (error?: unknown) => void
type Checkout = [
  { query: (sql: string, params: unknown[]) => Promise<unknown> },
  Release
]
type Driver = {
  obtainMasterConnection: () => Promise<Checkout>
  preciosasAudit?: boolean
}

const VARIABLES = [
  'actor_type',
  'actor_id',
  'actor_name',
  'actor_role',
  'ip',
  'request_id',
  'action'
]
const SET_SQL = `SELECT ${VARIABLES.map(
  (name, i) => `set_config('preciosas.${name}', $${i + 1}, false)`
).join(', ')}`

/**
 * Informa ao banco quem está agindo em cada conexão tirada do pool, para os
 * gatilhos do histórico. Só Postgres; chamar de novo não faz nada.
 */
export function applyAuditContext(dataSource: DataSource): DataSource {
  if (dataSource.options.type !== 'postgres') return dataSource
  const driver = dataSource.driver as unknown as Driver
  if (driver.preciosasAudit) return dataSource
  driver.preciosasAudit = true

  const obtain = driver.obtainMasterConnection.bind(driver)
  driver.obtainMasterConnection = async () => {
    // Antes do pool: com ele cheio, o callback roda no contexto de quem liberou.
    const context = auditContext.current()
    const values = [
      context?.actorType,
      context?.actorId,
      context?.actorName,
      context?.actorRole,
      context?.ip,
      context?.requestId,
      context?.action
    ].map((value) => value ?? '')

    const [connection, release] = await obtain()
    try {
      await connection.query(SET_SQL, values)
    } catch (error) {
      release(error)
      throw error
    }
    return [connection, release]
  }
  return dataSource
}
