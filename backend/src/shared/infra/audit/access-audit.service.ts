import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { DataSource } from 'typeorm'
import {
  AuditActorType,
  auditContext
} from '@/shared/infra/audit/audit-context'

export type AccessAction =
  | 'auth.login'
  | 'auth.login_failed'
  | 'auth.logout'
  | 'auth.password_changed'
  | 'auth.wrong_password'
  | 'auth.password_reset'
  | 'auth.reset_requested'
  | 'auth.reset_approved'
  | 'auth.reset_rejected'
  | 'customer.login'
  | 'customer.login_failed'
  | 'customer.logout'
  | 'customer.password_reset'
  | 'access.denied'
  | 'access.rate_limited'

export interface AccessEvent {
  action: AccessAction
  actorId?: string
  actorType?: AuditActorType
  actorName?: string
  actorRole?: string
}

/** Quem ataca repete: estas viram uma linha por minuto, com a contagem. */
const REPEATABLE = new Set<AccessAction>([
  'auth.login_failed',
  'customer.login_failed',
  'auth.wrong_password',
  'access.denied',
  'access.rate_limited'
])
const FLUSH_MS = 60_000
const MAX_PENDING = 1000
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i

const INSERT = `INSERT INTO audit_log
  (kind, action, actor_type, actor_id, actor_name, actor_role, ip, request_id, "after")
  VALUES ('ACCESS', $1, $2, $3, $4, $5, $6, $7, $8)`

interface Entry {
  params: unknown[]
  route: string | null
  count: number
}

/** Logins, trocas de senha e recusas. Falhar aqui nunca derruba o acesso. */
@Injectable()
export class AccessAuditService implements OnModuleDestroy {
  private readonly logger = new Logger(AccessAuditService.name)
  private pending = new Map<string, Entry>()
  private timer?: NodeJS.Timeout

  constructor(private readonly dataSource: DataSource) {}

  async record(event: AccessEvent): Promise<void> {
    const context = auditContext.current()
    const actorId = event.actorId ?? context?.actorId
    const entry: Entry = {
      params: [
        event.action,
        event.actorType ?? context?.actorType ?? 'ANONYMOUS',
        actorId && UUID.test(actorId) ? actorId : null,
        event.actorName ?? context?.actorName ?? null,
        event.actorRole ?? context?.actorRole ?? null,
        context?.ip ?? null,
        context?.requestId ?? null
      ],
      route: context?.action ?? null,
      count: 1
    }
    if (!REPEATABLE.has(event.action)) return this.write(entry, false)

    const key = [event.action, context?.ip, entry.route, actorId].join('|')
    const seen = this.pending.get(key)
    if (seen) {
      seen.count++
      return
    }
    this.pending.set(key, entry)
    if (this.pending.size >= MAX_PENDING) return this.flush()
    if (!this.timer) {
      this.timer = setTimeout(() => void this.flush(), FLUSH_MS)
      this.timer.unref()
    }
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    const entries = [...this.pending.values()]
    this.pending = new Map()
    for (const entry of entries) await this.write(entry, true)
  }

  async onModuleDestroy() {
    await this.flush()
  }

  private async write(entry: Entry, counted: boolean): Promise<void> {
    // Só o Postgres tem a tabela (os testes rápidos usam SQLite).
    if (this.dataSource.options.type !== 'postgres') return
    const after = {
      route: entry.route,
      ...(counted ? { count: entry.count } : {})
    }
    try {
      await this.dataSource.query(INSERT, [
        ...entry.params,
        JSON.stringify(after)
      ])
    } catch (error) {
      this.logger.error(
        `Não foi possível registrar ${String(entry.params[0])}: ${error instanceof Error ? error.message : 'erro'}`
      )
    }
  }
}
