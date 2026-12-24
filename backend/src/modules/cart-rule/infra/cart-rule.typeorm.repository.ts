import { holdingOrderSql } from '@/shared/infra/persistence/typeorm/usage-limit'
import { randomUUID } from 'crypto'
import type { UUID } from 'crypto'
import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import type { DataSource, EntityManager } from 'typeorm'
import type {
  CartRuleKind,
  CartRuleParams,
  CartRuleScope
} from '@/modules/cart-rule/domain/cart-rule.types'
import type {
  ActiveCartRule,
  CartRuleRepository
} from '@/modules/cart-rule/domain/repositories/cart-rule.repository'
import { effectivePerCustomerUses } from '@/modules/cart-rule/domain/services/cart-rule-limits'
import {
  consumeUsage,
  releaseUsage,
  type UsageSpec
} from '@/shared/infra/persistence/typeorm/usage-limit'

const SPEC: UsageSpec = {
  table: 'cart_rules',
  counter: 'uses_consumed',
  limit: 'max_uses'
}

interface Raw {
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
  created_at: Date
  first_purchase_only: boolean
  min_order_total: string | null
  min_items: number | null
  params: CartRuleParams
  max_uses: number | null
  uses_consumed: number
  per_customer_uses: number | null
  reserved: number
  customer_redemptions: number
  eligible: string[] | null
}

const SELECT_RULES = (
  customerParam: string
): string => `SELECT r.id, r.name, r.kind, r.code, r.starts_at, r.ends_at, r.ended_at, r.scope,
              r.exclude_promoted, r.stackable, r.priority, r.created_at,
              r.first_purchase_only, r.min_order_total::text AS min_order_total,
              r.min_items, r.params, r.max_uses, r.uses_consumed, r.per_customer_uses,
              (SELECT COUNT(*) FROM order_applied_rules oar
                 JOIN orders o ON o.id = oar.order_id
                WHERE oar.rule_id = r.id AND ${holdingOrderSql('now()')})::int AS reserved,
              (SELECT COUNT(*) FROM cart_rule_redemptions rd
                WHERE rd.rule_id = r.id AND ${customerParam}::uuid IS NOT NULL
                  AND rd.customer_id = ${customerParam}::uuid)::int AS customer_redemptions,
              (SELECT array_agg(rc.customer_id::text) FROM cart_rule_customers rc
                WHERE rc.rule_id = r.id) AS eligible
         FROM cart_rules r`

const toActive = (r: Raw): ActiveCartRule => {
  const perCustomer = effectivePerCustomerUses({
    perCustomerUses: r.per_customer_uses,
    firstPurchaseOnly: r.first_purchase_only
  })
  const exhausted =
    (r.max_uses !== null && r.uses_consumed >= r.max_uses) ||
    (perCustomer !== null && r.customer_redemptions >= perCustomer)
  return {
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
    createdAt: new Date(r.created_at),
    firstPurchaseOnly: r.first_purchase_only,
    minOrderTotal: r.min_order_total,
    minItems: r.min_items,
    params: r.params,
    maxUses: r.max_uses,
    usesConsumed: r.uses_consumed,
    perCustomerUses: r.per_customer_uses,
    reserved: r.reserved,
    customerRedemptions: r.customer_redemptions,
    exhausted,
    eligibleCustomerIds: r.eligible === null ? null : (r.eligible as UUID[])
  }
}

@Injectable()
export class CartRuleTypeOrmRepository implements CartRuleRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findActive(
    now: Date,
    couponCode: string | null,
    customerId: UUID | null
  ): Promise<ActiveCartRule[]> {
    const coupon = couponCode?.trim().toUpperCase() || null
    // Uma consulta só; reservados, resgates da cliente e exclusivas agregados por regra.
    const rows = (await this.dataSource.query(
      `${SELECT_RULES('$3')}
        WHERE (r.code IS NULL AND r.ended_at IS NULL
               AND r.starts_at <= $1 AND r.ends_at > $1)
           OR ($2::text IS NOT NULL AND UPPER(r.code) = $2::text)`,
      [now, coupon, customerId]
    )) as Raw[]
    return rows.map(toActive)
  }

  async findByIds(
    ids: UUID[],
    customerId: UUID | null
  ): Promise<ActiveCartRule[]> {
    if (ids.length === 0) return []
    const rows = (await this.dataSource.query(
      `${SELECT_RULES('$2')} WHERE r.id = ANY($1::uuid[])`,
      [ids, customerId]
    )) as Raw[]
    return rows.map(toActive)
  }

  async consumeAtomic(
    ruleId: UUID,
    customerId: UUID,
    orderId: UUID,
    discount: string
  ): Promise<boolean> {
    return this.dataSource.transaction((m) =>
      this.consume(m, ruleId, customerId, orderId, discount)
    )
  }

  async releaseAtomic(ruleId: UUID, orderId: UUID): Promise<void> {
    await this.dataSource.transaction((m) => this.release(m, ruleId, orderId))
  }

  async hasConfirmedSale(customerId: UUID): Promise<boolean> {
    const rows = (await this.dataSource.query(
      `SELECT 1 FROM sales
        WHERE customer_id = $1 AND status NOT IN ('PENDING', 'CANCELLED')
        UNION ALL
       SELECT 1 FROM orders
        WHERE customer_id = $1 AND status = 'CONFIRMED'
        LIMIT 1`,
      [customerId]
    )) as unknown[]
    return rows.length > 0
  }

  async consume(
    manager: EntityManager | undefined,
    ruleId: UUID,
    customerId: UUID,
    orderId: UUID,
    discount: string
  ): Promise<boolean> {
    const m = manager ?? this.dataSource.manager
    // 1. trava a linha da regra: consumos concorrentes da mesma regra
    //    (inclusive o limite por cliente) passam um de cada vez.
    const rule = (await m.query(
      `SELECT per_customer_uses, first_purchase_only FROM cart_rules WHERE id = $1 FOR UPDATE`,
      [ruleId]
    )) as { per_customer_uses: number | null; first_purchase_only: boolean }[]
    if (rule.length === 0) return false
    // 2. mesmo pedido já resgatou: nada a fazer
    const done = (await m.query(
      `SELECT 1 FROM cart_rule_redemptions WHERE rule_id = $1 AND order_id = $2`,
      [ruleId, orderId]
    )) as unknown[]
    if (done.length > 0) return true
    // 3. limite por cliente
    const per = effectivePerCustomerUses({
      perCustomerUses: rule[0].per_customer_uses,
      firstPurchaseOnly: rule[0].first_purchase_only
    })
    if (per !== null) {
      const [{ n }] = (await m.query(
        `SELECT COUNT(*)::int AS n FROM cart_rule_redemptions
          WHERE rule_id = $1 AND customer_id = $2`,
        [ruleId, customerId]
      )) as { n: number }[]
      if (n >= per) return false
    }
    // 4. limite total e 5. resgate
    if (!(await consumeUsage(m, SPEC, ruleId, 1))) return false
    await m.query(
      `INSERT INTO cart_rule_redemptions (id, rule_id, order_id, customer_id, discount)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), ruleId, orderId, customerId, discount]
    )
    return true
  }

  async release(
    manager: EntityManager | undefined,
    ruleId: UUID,
    orderId: UUID
  ): Promise<void> {
    const m = manager ?? this.dataSource.manager
    const rows = (await m.query(
      `DELETE FROM cart_rule_redemptions WHERE rule_id = $1 AND order_id = $2 RETURNING id`,
      [ruleId, orderId]
    )) as unknown
    const returned =
      Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows
    if ((returned as unknown[]).length > 0)
      await releaseUsage(m, SPEC, ruleId, 1)
  }
}
