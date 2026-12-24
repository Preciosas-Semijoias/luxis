import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'

export type AuditActorType = 'USER' | 'CUSTOMER' | 'SYSTEM' | 'ANONYMOUS'

/** Quem está agindo; o banco recebe isto a cada conexão (ver audit-connection). */
export interface AuditContext {
  actorType: AuditActorType
  actorId?: string
  actorName?: string
  actorRole?: string
  ip?: string
  requestId?: string
  action?: string
}

const storage = new AsyncLocalStorage<AuditContext>()

export const auditContext = {
  run: <T>(context: AuditContext, fn: () => T): T => storage.run(context, fn),
  current: (): AuditContext | undefined => storage.getStore()
}

export const runAsJob = <T>(name: string, fn: () => Promise<T>): Promise<T> =>
  auditContext.run(
    { actorType: 'SYSTEM', action: `job:${name}`, requestId: randomUUID() },
    fn
  )
