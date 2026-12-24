import { Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'
import {
  AuditChangeDto,
  AuditEntryDto,
  AuditLogPageDto,
  AuditLogQueryDto
} from '@/modules/audit/application/dtos/audit-log.dto'

const MAX_CHANGES = 50

interface Row {
  grp: string
  occurred_at: Date
  kind: 'CHANGE' | 'ACCESS'
  action: string | null
  actor_type: AuditEntryDto['actorType']
  actor_id: string | null
  actor_name: string | null
  actor_role: string | null
  ip: string | null
  entity: string | null
  entity_id: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  change_count: number
}

/** Uma linha por requisição (ou job); sem id de requisição, a própria linha. */
const GROUP = 'COALESCE(request_id, id)'

@Injectable()
export class ListAuditLogUseCase {
  constructor(private readonly dataSource: DataSource) {}

  async execute(query: AuditLogQueryDto): Promise<AuditLogPageDto> {
    const { page = 1, limit = 25 } = query
    const params: unknown[] = []
    const where: string[] = []
    const filter = (sql: string, value: unknown) => {
      if (value === undefined) return
      params.push(value)
      where.push(sql.replace('?', `$${params.length}`))
    }
    filter('occurred_at >= ?', query.from)
    filter('occurred_at <= ?', query.to)
    filter('actor_id = ANY(?)', query.actorId)
    filter('entity = ANY(?)', query.entity)
    filter('kind = ?', query.kind)
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''

    const [{ total }] = await this.dataSource.query(
      `SELECT COUNT(DISTINCT ${GROUP})::int AS total FROM audit_log ${clause}`,
      params
    )
    const groups: { grp: string }[] = await this.dataSource.query(
      `SELECT ${GROUP} AS grp FROM audit_log ${clause}
        GROUP BY 1 ORDER BY MAX(occurred_at) DESC, 1
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit]
    )
    if (groups.length === 0) return { items: [], total }

    // Todos os eventos de acesso e as primeiras mudanças de cada grupo.
    const rows: Row[] = await this.dataSource.query(
      `WITH picked AS (
         SELECT ${GROUP} AS grp, *,
                ROW_NUMBER() OVER (PARTITION BY ${GROUP}, kind ORDER BY occurred_at, id) AS position,
                (COUNT(*) FILTER (WHERE kind = 'CHANGE') OVER (PARTITION BY ${GROUP}))::int AS change_count
           FROM audit_log
          WHERE (request_id = ANY($1::uuid[]) OR (request_id IS NULL AND id = ANY($1::uuid[])))
       )
       SELECT * FROM picked WHERE kind = 'ACCESS' OR position <= ${MAX_CHANGES}
        ORDER BY occurred_at, id`,
      [groups.map((g) => g.grp)]
    )

    const byGroup = new Map<string, Row[]>()
    for (const row of rows) {
      byGroup.set(row.grp, [...(byGroup.get(row.grp) ?? []), row])
    }
    const items = groups.map(({ grp }) => this.toEntry(byGroup.get(grp) ?? []))
    await this.nameCustomers(items)
    return { items, total }
  }

  private toEntry(rows: Row[]): AuditEntryDto {
    const access = rows.find((r) => r.kind === 'ACCESS')
    const changes = rows.filter((r) => r.kind === 'CHANGE')
    // Quem agiu: a primeira linha identificada (o resto pode ser anônimo).
    const main = access ?? changes[0]
    const actor = rows.find((r) => r.actor_type !== 'ANONYMOUS') ?? main
    const accessData = access?.after as
      | { route?: string; count?: number }
      | null
      | undefined
    return {
      id: main.grp,
      occurredAt: rows[rows.length - 1].occurred_at.toISOString(),
      kind: changes.length > 0 ? 'CHANGE' : 'ACCESS',
      action: main.action ?? '',
      route: accessData?.route ?? changes[0]?.action ?? null,
      actorType: actor.actor_type,
      actorId: actor.actor_id,
      actorName: actor.actor_name,
      actorRole: actor.actor_role,
      ip: main.ip,
      count: accessData?.count ?? null,
      changeCount: changes[0]?.change_count ?? 0,
      changes: changes.map(
        (r): AuditChangeDto => ({
          entity: r.entity ?? '',
          entityId: r.entity_id ?? '',
          op: !r.before ? 'INSERT' : !r.after ? 'DELETE' : 'UPDATE',
          before: r.before,
          after: r.after
        })
      )
    }
  }

  /** O histórico não guarda nome de cliente: vem do cadastro de hoje. */
  private async nameCustomers(items: AuditEntryDto[]): Promise<void> {
    const customers = items.filter(
      (i) => i.actorType === 'CUSTOMER' && i.actorId
    )
    if (customers.length === 0) return
    const rows: { sub: string; name: string }[] = await this.dataSource.query(
      `SELECT cognito_sub AS sub, name FROM customers WHERE cognito_sub = ANY($1)`,
      [customers.map((i) => i.actorId)]
    )
    const names = new Map(rows.map((r) => [r.sub, r.name]))
    for (const item of customers) {
      item.actorName = names.get(item.actorId as string) ?? null
    }
  }
}
