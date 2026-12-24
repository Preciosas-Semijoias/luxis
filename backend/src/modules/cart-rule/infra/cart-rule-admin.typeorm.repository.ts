import { holdingOrderSql } from '@/shared/infra/persistence/typeorm/usage-limit'
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { randomUUID, type UUID } from 'crypto'
import type { DataSource, EntityManager } from 'typeorm'
import type {
  CartRuleKind,
  CartRuleParams,
  CartRuleScope
} from '@/modules/cart-rule/domain/cart-rule.types'
import type {
  CartRuleAdminRepository,
  CartRuleCrossCheck,
  CartRulePageFilter,
  CartRulePatch,
  CartRuleView,
  CartRuleWrite
} from '@/modules/cart-rule/domain/repositories/cart-rule-admin.repository'
import { assertOfferInsideCampaign } from '@/shared/infra/persistence/typeorm/campaign-link'
import { likeTerm } from '@/shared/infra/persistence/typeorm/page-helpers'

interface RawRule {
  id: string
  name: string
  kind: string
  code: string | null
  starts_at: Date
  ends_at: Date
  ended_at: Date | null
  scope: CartRuleScope
  exclude_promoted: boolean
  stackable: boolean
  priority: number
  max_uses: number | null
  uses_consumed: number
  per_customer_uses: number | null
  first_purchase_only: boolean
  min_order_total: string | null
  min_items: number | null
  params: CartRuleParams
  created_by: string
  created_at: Date
  campaign_id: string | null
  campaign_name: string | null
  reserved: number
  customers: string[]
}

/**
 * Mesmo estado de `computeCartRuleStatus`, em SQL (para filtrar e paginar).
 * $1 = agora (timestamptz). Mudar uma regra aqui exige mudar lá.
 */
const STATUS_SQL = `CASE
  WHEN r.ended_at IS NOT NULL OR r.ends_at <= $1 THEN 'ENDED'
  WHEN r.starts_at > $1 THEN 'SCHEDULED'
  WHEN r.max_uses IS NOT NULL AND r.uses_consumed >= r.max_uses THEN 'EXHAUSTED'
  ELSE 'ACTIVE'
END`

/** Campos que só valem antes de a regra começar. */
const STRUCTURAL = [
  'kind',
  'code',
  'startsAt',
  'scope',
  'excludePromoted',
  'stackable',
  'priority',
  'firstPurchaseOnly',
  'minOrderTotal',
  'minItems',
  'params',
  'customerIds'
] as const

const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.entries(x).sort(([a], [b]) => a.localeCompare(b))
        )
      : x
  )
const sameSet = (a: string[], b: string[]) =>
  canon([...a].sort()) === canon([...b].sort())

const isCodeConflict = (e: unknown): boolean => {
  const x = e as {
    code?: string
    constraint?: string
    driverError?: { code?: string; constraint?: string }
  }
  const code = x?.code ?? x?.driverError?.code
  const constraint = x?.constraint ?? x?.driverError?.constraint ?? ''
  return code === '23505' && constraint.includes('code')
}

const rows = <T>(r: unknown): T[] =>
  (Array.isArray(r) && Array.isArray(r[0]) ? r[0] : r) as T[]

@Injectable()
export class CartRuleAdminTypeOrmRepository implements CartRuleAdminRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async create(input: CartRuleWrite & { createdBy: UUID }): Promise<UUID> {
    const id = randomUUID() as UUID
    try {
      await this.dataSource.transaction(async (m) => {
        if (input.campaignId) {
          await assertOfferInsideCampaign(
            m,
            input.campaignId,
            input.startsAt,
            input.endsAt
          )
        }
        await m.query(
          `INSERT INTO cart_rules
             (id, name, kind, code, starts_at, ends_at, scope, exclude_promoted, stackable,
              priority, max_uses, per_customer_uses, first_purchase_only, min_order_total,
              min_items, params, created_by, campaign_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18)`,
          [
            id,
            input.name,
            input.kind,
            input.code,
            input.startsAt,
            input.endsAt,
            JSON.stringify(input.scope),
            input.excludePromoted,
            input.stackable,
            input.priority,
            input.maxUses,
            input.perCustomerUses,
            input.firstPurchaseOnly,
            input.minOrderTotal,
            input.minItems,
            JSON.stringify(input.params),
            input.createdBy,
            input.campaignId ?? null
          ]
        )
        await this.insertCustomers(m, id, input.customerIds)
      })
    } catch (e) {
      if (isCodeConflict(e))
        throw new ConflictException('Já existe uma regra com este código.')
      throw e
    }
    return id
  }

  async update(
    id: UUID,
    patch: CartRulePatch,
    now: Date = new Date(),
    crossCheck?: CartRuleCrossCheck
  ): Promise<void> {
    try {
      await this.dataSource.transaction((m) =>
        this.updateLocked(m, id, patch, now, crossCheck)
      )
    } catch (e) {
      if (isCodeConflict(e))
        throw new ConflictException('Já existe uma regra com este código.')
      throw e
    }
  }

  /**
   * Reconfere sob o lock da regra (o caso de uso leu fora da transação):
   * começar, encerrar ou consumir entre a leitura e a gravação não pode deixar
   * trocar o que só vale antes, baixar um limite, nem reabrir regra encerrada.
   */
  private async updateLocked(
    m: EntityManager,
    id: UUID,
    patch: CartRulePatch,
    now: Date,
    crossCheck?: CartRuleCrossCheck
  ): Promise<void> {
    const [row] = (await m.query(
      `SELECT kind, code, starts_at, ends_at, ended_at, max_uses, uses_consumed,
              per_customer_uses, scope, exclude_promoted, stackable, priority,
              first_purchase_only, min_order_total::text AS min_order_total,
              min_items, params, campaign_id
         FROM cart_rules WHERE id = $1 FOR UPDATE`,
      [id]
    )) as {
      kind: string
      code: string | null
      starts_at: Date
      ends_at: Date
      ended_at: Date | null
      max_uses: number | null
      uses_consumed: number
      per_customer_uses: number | null
      scope: CartRuleScope
      exclude_promoted: boolean
      stackable: boolean
      priority: number
      first_purchase_only: boolean
      min_order_total: string | null
      min_items: number | null
      params: CartRuleParams
      campaign_id: string | null
    }[]
    if (!row) throw new NotFoundException('Regra não encontrada.')

    const defined = (k: keyof CartRulePatch) => patch[k] !== undefined
    const ENDED = 'Regra encerrada: só o nome pode ser alterado.'
    if (row.ended_at !== null) {
      const others = (Object.keys(patch) as (keyof CartRulePatch)[]).filter(
        (k) => k !== 'name' && k !== 'validatedKind' && defined(k)
      )
      if (others.length > 0) throw new ConflictException(ENDED)
      if (patch.name !== undefined)
        await m.query(`UPDATE cart_rules SET name = $2 WHERE id = $1`, [
          id,
          patch.name
        ])
      return
    }

    const startsAt = patch.startsAt ?? new Date(row.starts_at)
    const endsAt = patch.endsAt ?? new Date(row.ends_at)
    if (!(endsAt.getTime() > startsAt.getTime()))
      throw new BadRequestException(
        'A data de término deve ser depois da data de início.'
      )

    const campaignId =
      patch.campaignId !== undefined ? patch.campaignId : row.campaign_id
    if (
      campaignId &&
      (patch.campaignId !== undefined ||
        patch.startsAt !== undefined ||
        patch.endsAt !== undefined)
    )
      await assertOfferInsideCampaign(m, campaignId, startsAt, endsAt)

    const started = new Date(row.starts_at).getTime() <= now.getTime()
    const STARTED = 'A regra já começou: '
    const customers = defined('customerIds')
      ? (
          (await m.query(
            `SELECT customer_id::text AS id FROM cart_rule_customers WHERE rule_id = $1`,
            [id]
          )) as { id: string }[]
        ).map((r) => r.id)
      : []

    if (
      patch.kind === undefined &&
      patch.validatedKind !== undefined &&
      patch.validatedKind !== row.kind
    )
      throw new ConflictException(
        'A regra mudou de tipo enquanto você editava: recarregue e tente de novo.'
      )

    // Duas edições de campos diferentes (params x escopo) podem ter sido
    // validadas cada uma contra a linha antiga: revalida o estado FINAL.
    if (
      crossCheck &&
      !started &&
      (defined('kind') || defined('scope') || defined('params'))
    )
      await crossCheck({
        kind: patch.kind ?? (row.kind as CartRuleKind),
        scope: patch.scope ?? row.scope,
        params: patch.params ?? row.params
      })

    const limitOk = (v: number | null, current: number | null) =>
      v === null || (current !== null && v >= current)
    if (started) {
      const same: Record<(typeof STRUCTURAL)[number], () => boolean> = {
        kind: () => patch.kind === row.kind,
        code: () =>
          patch.code === null || patch.code === undefined
            ? row.code === null
            : patch.code.toUpperCase() === row.code,
        startsAt: () =>
          patch.startsAt?.getTime() === new Date(row.starts_at).getTime(),
        scope: () =>
          patch.scope?.all === row.scope.all &&
          sameSet(patch.scope?.models ?? [], row.scope.models) &&
          sameSet(patch.scope?.categories ?? [], row.scope.categories),
        excludePromoted: () => patch.excludePromoted === row.exclude_promoted,
        stackable: () => patch.stackable === row.stackable,
        priority: () => patch.priority === row.priority,
        firstPurchaseOnly: () =>
          patch.firstPurchaseOnly === row.first_purchase_only,
        minOrderTotal: () =>
          patch.minOrderTotal === null || patch.minOrderTotal === undefined
            ? row.min_order_total === null
            : row.min_order_total !== null &&
              Number(patch.minOrderTotal) === Number(row.min_order_total),
        minItems: () => (patch.minItems ?? null) === row.min_items,
        params: () => canon(patch.params) === canon(row.params),
        customerIds: () => sameSet(patch.customerIds ?? [], customers)
      }
      for (const k of STRUCTURAL)
        if (defined(k) && !same[k]())
          throw new ConflictException(
            `${STARTED}só o nome, o fim e o aumento dos limites podem mudar.`
          )
      if (patch.maxUses !== undefined && !limitOk(patch.maxUses, row.max_uses))
        throw new ConflictException(
          'O limite de usos só pode aumentar depois que a regra começa.'
        )
      if (
        patch.perCustomerUses !== undefined &&
        !limitOk(patch.perCustomerUses, row.per_customer_uses)
      )
        throw new ConflictException(
          'O limite por cliente só pode aumentar depois que a regra começa.'
        )
    }
    // nunca abaixo do consumido (o CHECK da tabela daria 500)
    if (
      patch.maxUses !== undefined &&
      patch.maxUses !== null &&
      patch.maxUses < row.uses_consumed
    )
      throw new ConflictException(
        'O limite de usos não pode ficar abaixo dos usos já consumidos.'
      )

    const sets: string[] = []
    const params: unknown[] = [id]
    const set = (column: string, value: unknown, cast = '') => {
      params.push(value)
      sets.push(`${column} = $${params.length}${cast}`)
    }
    if (patch.name !== undefined) set('name', patch.name)
    if (patch.endsAt !== undefined) set('ends_at', patch.endsAt)
    if (patch.maxUses !== undefined) set('max_uses', patch.maxUses)
    if (patch.perCustomerUses !== undefined)
      set('per_customer_uses', patch.perCustomerUses)
    if (patch.campaignId !== undefined) set('campaign_id', patch.campaignId)
    if (!started) {
      if (patch.kind !== undefined) set('kind', patch.kind)
      if (patch.code !== undefined) set('code', patch.code)
      if (patch.startsAt !== undefined) set('starts_at', patch.startsAt)
      if (patch.scope !== undefined)
        set('scope', JSON.stringify(patch.scope), '::jsonb')
      if (patch.excludePromoted !== undefined)
        set('exclude_promoted', patch.excludePromoted)
      if (patch.stackable !== undefined) set('stackable', patch.stackable)
      if (patch.priority !== undefined) set('priority', patch.priority)
      if (patch.firstPurchaseOnly !== undefined)
        set('first_purchase_only', patch.firstPurchaseOnly)
      if (patch.minOrderTotal !== undefined)
        set('min_order_total', patch.minOrderTotal)
      if (patch.minItems !== undefined) set('min_items', patch.minItems)
      if (patch.params !== undefined)
        set('params', JSON.stringify(patch.params), '::jsonb')
    }
    if (sets.length > 0)
      await m.query(
        `UPDATE cart_rules SET ${sets.join(', ')} WHERE id = $1`,
        params
      )
    if (!started && patch.customerIds !== undefined) {
      await m.query(`DELETE FROM cart_rule_customers WHERE rule_id = $1`, [id])
      await this.insertCustomers(m, id, patch.customerIds)
    }
  }

  async end(id: UUID, now: Date): Promise<void> {
    // um UPDATE condicional decide a corrida entre dois encerramentos
    const done = rows<{ id: string }>(
      await this.dataSource.query(
        `UPDATE cart_rules SET ended_at = $2
          WHERE id = $1 AND ended_at IS NULL AND ends_at > $2
          RETURNING id`,
        [id, now]
      )
    )
    if (done.length > 0) return
    const exists = (await this.dataSource.query(
      `SELECT 1 FROM cart_rules WHERE id = $1`,
      [id]
    )) as unknown[]
    if (exists.length === 0)
      throw new NotFoundException('Regra não encontrada.')
    throw new ConflictException('A regra já está encerrada.')
  }

  async findById(id: UUID): Promise<CartRuleView | null> {
    return (await this.load([id]))[0] ?? null
  }

  async findPage(
    filter: CartRulePageFilter,
    now: Date
  ): Promise<{ items: CartRuleView[]; total: number }> {
    const params: unknown[] = [now]
    const where: string[] = []
    if (filter.kind) {
      params.push(filter.kind)
      where.push(`r.kind = $${params.length}`)
    }
    if (filter.campaignId) {
      params.push(filter.campaignId)
      where.push(`r.campaign_id = $${params.length}`)
    }
    if (filter.q) {
      params.push(likeTerm(filter.q))
      where.push(
        `(r.name ILIKE $${params.length} OR r.code ILIKE $${params.length})`
      )
    }
    const base = `FROM cart_rules r ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`
    const sub = `SELECT r.id, r.starts_at, r.created_at, ${STATUS_SQL} AS status ${base}`
    const statusClause = filter.status
      ? (params.push(filter.status), `WHERE s.status = $${params.length}`)
      : ''
    const total = (await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM (${sub}) s ${statusClause}`,
      params
    )) as { n: number }[]
    params.push(filter.limit, (filter.page - 1) * filter.limit)
    const ids = (await this.dataSource.query(
      `SELECT s.id FROM (${sub}) s ${statusClause}
        ORDER BY s.starts_at DESC, s.created_at DESC, s.id
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    )) as { id: UUID }[]
    return {
      items: await this.load(ids.map((r) => r.id)),
      total: total[0]?.n ?? 0
    }
  }

  async findExistingCategoryIds(ids: UUID[]): Promise<UUID[]> {
    if (ids.length === 0) return []
    const found = (await this.dataSource.query(
      `SELECT id FROM categories WHERE id = ANY($1::uuid[])`,
      [ids]
    )) as { id: UUID }[]
    return found.map((r) => r.id)
  }

  async findExistingCustomerIds(ids: UUID[]): Promise<UUID[]> {
    if (ids.length === 0) return []
    const found = (await this.dataSource.query(
      `SELECT id FROM customers WHERE id = ANY($1::uuid[])`,
      [ids]
    )) as { id: UUID }[]
    return found.map((r) => r.id)
  }

  private async insertCustomers(
    m: EntityManager,
    ruleId: UUID,
    customerIds: UUID[]
  ): Promise<void> {
    if (customerIds.length === 0) return
    await m.query(
      `INSERT INTO cart_rule_customers (rule_id, customer_id)
       SELECT $1, UNNEST($2::uuid[])`,
      [ruleId, customerIds]
    )
  }

  /** Regras pelos ids, na ordem recebida, com reservas e clientes numa consulta só (sem N+1). */
  private async load(ids: UUID[]): Promise<CartRuleView[]> {
    if (ids.length === 0) return []
    const found = (await this.dataSource.query(
      `SELECT r.id, r.name, r.kind, r.code, r.starts_at, r.ends_at, r.ended_at, r.scope,
              r.exclude_promoted, r.stackable, r.priority, r.max_uses, r.uses_consumed,
              r.per_customer_uses, r.first_purchase_only,
              r.min_order_total::text AS min_order_total, r.min_items, r.params,
              r.created_by, r.created_at, r.campaign_id, c.name AS campaign_name,
              (SELECT COUNT(*) FROM order_applied_rules oar
                 JOIN orders o ON o.id = oar.order_id
                WHERE oar.rule_id = r.id AND ${holdingOrderSql('now()')})::int AS reserved,
              COALESCE((SELECT array_agg(rc.customer_id::text ORDER BY rc.customer_id)
                          FROM cart_rule_customers rc WHERE rc.rule_id = r.id), '{}') AS customers
         FROM cart_rules r LEFT JOIN campaigns c ON c.id = r.campaign_id
        WHERE r.id = ANY($1::uuid[])`,
      [ids]
    )) as RawRule[]
    const byId = new Map(found.map((r) => [r.id, r]))
    return ids.flatMap((id) => {
      const r = byId.get(id)
      if (!r) return []
      return [
        {
          id: r.id as UUID,
          name: r.name,
          kind: r.kind as CartRuleKind,
          code: r.code,
          startsAt: new Date(r.starts_at),
          endsAt: new Date(r.ends_at),
          endedAt: r.ended_at ? new Date(r.ended_at) : null,
          scope: r.scope,
          excludePromoted: r.exclude_promoted,
          stackable: r.stackable,
          priority: r.priority,
          maxUses: r.max_uses,
          usesConsumed: r.uses_consumed,
          perCustomerUses: r.per_customer_uses,
          firstPurchaseOnly: r.first_purchase_only,
          minOrderTotal: r.min_order_total,
          minItems: r.min_items,
          params: r.params,
          customerIds: r.customers as UUID[],
          createdBy: r.created_by as UUID,
          createdAt: new Date(r.created_at),
          reserved: r.reserved,
          campaignId: r.campaign_id as UUID | null,
          campaignName: r.campaign_name
        }
      ]
    })
  }
}
