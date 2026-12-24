import { holdingOrderSql } from '@/shared/infra/persistence/typeorm/usage-limit'

/**
 * Teto de saldo que uma cliente segura por alvo. Sem ele, uma conta esgota a
 * promoção com um pedido só. O pedido pode ser maior; a confirmação continua
 * barrando no limite real.
 */
export const MAX_HELD_UNITS_PER_CUSTOMER = 5

/**
 * Regra única da reserva de promoção, por alvo `t`: unidades (menos retiradas)
 * de pedidos CONTACTED, e de pedidos NEW criados há menos de 48 horas. O pedido
 * não expira nem muda de preço; vencido o prazo, só deixa de segurar saldo
 * (volta a segurar se for para CONTACTED). Confirmado já está em `units_consumed`.
 * `nowParam` é o placeholder do instante atual; `andWhere`, um filtro a mais.
 */
export const reservedUnitsSql = (nowParam: string, andWhere = ''): string =>
  `COALESCE((
    SELECT SUM(per.units)
      FROM (
        SELECT LEAST(SUM(oi.quantity - oi.retired_quantity),
                     ${MAX_HELD_UNITS_PER_CUSTOMER}) AS units
          FROM order_items oi
          JOIN orders o ON o.id = oi.order_id
         WHERE oi.promotion_target_id = t.id
           AND ${holdingOrderSql(`${nowParam}::timestamptz`)}
           ${andWhere}
         GROUP BY COALESCE(o.customer_id, o.id)
      ) per
  ), 0)::int`
