import type { EntityManager } from 'typeorm'

/**
 * Contador com limite, consumido de forma atômica. A promoção usa
 * `promotion_targets.units_consumed/unit_limit`; a regra de carrinho usa
 * `cart_rules.uses_consumed/max_uses`.
 */
export type UsageSpec =
  | {
      table: 'promotion_targets'
      counter: 'units_consumed'
      limit: 'unit_limit'
    }
  | {
      table: 'cart_rules'
      counter: 'uses_consumed'
      limit: 'max_uses'
    }

// Nomes vão para o SQL: só entram os desta lista (nunca texto livre).
const ALLOWED: Record<string, { counters: string[]; limits: string[] }> = {
  promotion_targets: { counters: ['units_consumed'], limits: ['unit_limit'] },
  cart_rules: { counters: ['uses_consumed'], limits: ['max_uses'] }
}

function assertSpec(spec: UsageSpec, id: string, amount: number): void {
  const allowed = ALLOWED[spec.table]
  if (
    !allowed ||
    !allowed.counters.includes(spec.counter) ||
    !allowed.limits.includes(spec.limit)
  ) {
    throw new Error('usage-limit: tabela ou coluna fora da lista permitida')
  }
  if (!Number.isInteger(amount) || amount < 1) {
    throw new Error('usage-limit: quantidade deve ser inteiro >= 1')
  }
  if (!id) throw new Error('usage-limit: id obrigatório')
}

/**
 * Soma `amount` ao contador se couber no limite (ou se não há limite).
 * Um único UPDATE condicional: duas chamadas concorrentes não passam do limite.
 */
export async function consumeUsage(
  manager: EntityManager,
  spec: UsageSpec,
  id: string,
  amount: number
): Promise<boolean> {
  assertSpec(spec, id, amount)
  const rows = (await manager.query(
    `UPDATE "${spec.table}"
        SET "${spec.counter}" = "${spec.counter}" + $2
      WHERE "id" = $1
        AND ("${spec.limit}" IS NULL OR "${spec.counter}" + $2 <= "${spec.limit}")
      RETURNING "id"`,
    [id, amount]
  )) as unknown
  // pg devolve [rows, count] em UPDATE ... RETURNING no TypeORM
  const returned =
    Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows
  return (returned as unknown[]).length > 0
}

/** Devolve `amount` ao contador, sem nunca ficar abaixo de zero. */
export async function releaseUsage(
  manager: EntityManager,
  spec: UsageSpec,
  id: string,
  amount: number
): Promise<void> {
  assertSpec(spec, id, amount)
  await manager.query(
    `UPDATE "${spec.table}"
        SET "${spec.counter}" = GREATEST(0, "${spec.counter}" - $2)
      WHERE "id" = $1`,
    [id, amount]
  )
}

/** Unidades que ainda cabem; `null` = sem limite. Nunca negativo. */
export function remainingUnits(
  limit: number | null,
  consumed: number,
  reserved: number
): number | null {
  if (limit === null) return null
  return Math.max(0, limit - consumed - reserved)
}

/** Pedido NEW segura unidades ou usos de um limite só neste prazo. */
export const NEW_ORDER_HOLD_HOURS = 48

/**
 * Pedido `o` que conta como reserva: CONTACTED, ou NEW criado há menos de 48 h
 * em relação a `nowSql`. O pedido não expira; só deixa de segurar saldo.
 */
export const holdingOrderSql = (nowSql: string): string =>
  `(o.status = 'CONTACTED'
    OR (o.status = 'NEW'
        AND o.created_at > ${nowSql} - interval '${NEW_ORDER_HOLD_HOURS} hours'))`
