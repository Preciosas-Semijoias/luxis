import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { randomUUID, UUID } from 'crypto'
import { DataSource, EntityManager } from 'typeorm'
import { OrderAppliedRule } from '@/modules/order/domain/entities/order-applied-rule.entity'
import { OrderItem } from '@/modules/order/domain/entities/order-item.entity'
import { Order } from '@/modules/order/domain/entities/order.entity'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import { OrderAssignedBy } from '@/modules/order/domain/enums/order-assigned-by.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import {
  AdminOrderFilter,
  AdminOrderRow,
  NearbyHolderQuery,
  NearbyHolderRow,
  OrderDetailRecord,
  OrderRepository,
  ResellerOrderRow,
  RouteOrderCommand,
  RoutedOrder
} from '@/modules/order/domain/repositories/order.repository'
import { generateOrderCode } from '@/modules/order/domain/services/order-code'
import { orderItemsKey } from '@/modules/order/domain/services/order-idempotency'
import {
  pickResellerByCoverage,
  RouteCandidate
} from '@/modules/order/domain/services/order-routing'
import { toLikePattern } from '@/modules/order/domain/services/order-search'
import { normalizeWhatsapp } from '@/modules/order/domain/services/order-whatsapp'
import {
  geoParams,
  HAVERSINE_KM_SQL,
  RESELLER_IN_BOX_SQL
} from '@/shared/infra/persistence/typeorm/geo-sql'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'

/** Chave do lock consultivo que serializa o roteamento (ver `routeAndCreate`). */
const ROUTING_LOCK_KEY = 'preciosas.order.routing'
/** Segurança: nunca traz mais candidatas que isto (o raio já limita muito). */
const MAX_CANDIDATES = 200
const MAX_CODE_ATTEMPTS = 10

interface OrderRow {
  id: UUID
  code: string
  customer_id: UUID
  reseller_id: UUID | null
  assigned_by: string
  distance_km: string | null
  status: string
  wa_opened_at: Date | null
  contacted_at: Date | null
  created_at: Date
  updated_at: Date
  migrated: boolean
}

interface ItemRow {
  id: UUID
  order_id: UUID
  product_model_id: UUID
  quantity: number
  unit_price: string
  availability: string
  retired_quantity: number
  base_price: string | null
  promotion_id: UUID | null
  promotion_target_id: UUID | null
  discount: string
  confirmed_discount: string | null
}

const ORDER_COLUMNS = `l.id, l.code, l.customer_id, l.reseller_id,
  l.assigned_by, l.distance_km, l.status, l.wa_opened_at, l.contacted_at,
  l.created_at, l.updated_at, l.migrated`

/** Nomes dos itens do pedido numa string só (listas do admin e da revendedora). */
const PRODUCT_NAMES_SQL = `(SELECT string_agg(pm2.name, ', ' ORDER BY pm2.name)
    FROM order_items oi JOIN product_models pm2 ON pm2.id = oi.product_model_id
   WHERE oi.order_id = l.id)`

/** Itens distintos do pedido, resumo "2x Brinco, 1x Anel" e total (listas). */
const ITEM_COUNT_SQL = `(SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = l.id)`
const ITEMS_SUMMARY_SQL = `(SELECT string_agg(oi.quantity || 'x ' || pm2.name, ', ' ORDER BY pm2.name)
    FROM order_items oi JOIN product_models pm2 ON pm2.id = oi.product_model_id
   WHERE oi.order_id = l.id)`
/**
 * Total do pedido: confirmado com desfecho gravado usa o desconto da venda e
 * só as peças que saíram; os demais, o desconto do pedido.
 */
const ORDER_TOTAL_SQL = `(SELECT COALESCE(SUM(
      CASE WHEN l.status = 'CONFIRMED' AND oi.confirmed_discount IS NOT NULL
           THEN (oi.quantity - oi.retired_quantity) * oi.unit_price - oi.confirmed_discount
           ELSE oi.quantity * oi.unit_price - oi.discount END), 0)
    FROM order_items oi WHERE oi.order_id = l.id)`
const SUMMARY_COLUMNS_SQL = `${PRODUCT_NAMES_SQL} AS product_name, ${ITEM_COUNT_SQL} AS item_count,
       ${ITEMS_SUMMARY_SQL} AS items_summary, ${ORDER_TOTAL_SQL} AS order_total`

interface SummaryRow {
  product_name: string
  item_count: number
  items_summary: string
  order_total: string | number
}

const toSummary = (r: SummaryRow) => ({
  productName: r.product_name,
  itemCount: Number(r.item_count),
  itemsSummary: r.items_summary,
  total: Number(r.order_total).toFixed(2)
})

const toItem = (r: ItemRow): OrderItem =>
  new OrderItem(
    r.id,
    r.product_model_id,
    r.quantity,
    Number(r.unit_price).toFixed(2),
    r.availability as OrderItemAvailability,
    r.retired_quantity,
    r.base_price === null ? null : Number(r.base_price).toFixed(2),
    r.promotion_id,
    r.promotion_target_id,
    Number(r.discount ?? 0).toFixed(2),
    r.confirmed_discount === null || r.confirmed_discount === undefined
      ? null
      : Number(r.confirmed_discount).toFixed(2)
  )

const toOrder = (
  r: OrderRow,
  items: OrderItem[] = [],
  appliedRules: OrderAppliedRule[] = []
): Order =>
  new Order(
    r.id,
    r.code,
    r.customer_id,
    r.reseller_id,
    r.assigned_by as OrderAssignedBy,
    r.distance_km === null ? null : Number(r.distance_km),
    r.status as OrderStatus,
    r.wa_opened_at,
    r.contacted_at,
    r.created_at,
    r.updated_at,
    items,
    r.migrated,
    appliedRules
  )

/**
 * Persistência dos pedidos em SQL direto (a escolha da revendedora precisa de
 * Haversine, caixa envolvente e travas, que o ORM não expressa bem). Todos os
 * valores entram por parâmetro.
 */
@Injectable()
export class OrderTypeOrmRepository implements OrderRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Tudo numa transação. Primeiro um lock consultivo de transação global do
   * roteamento: os pedidos do site são poucos por dia, e serializar a escolha
   * dá (1) idempotência sem corrida, (2) `last_order_at` sempre lido depois do
   * commit do pedido anterior (rodízio justo) e (3) ausência de deadlock, já
   * que o único outro lock é a linha de UMA revendedora, tomada depois dele.
   */
  async routeAndCreate(command: RouteOrderCommand): Promise<RoutedOrder> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        ROUTING_LOCK_KEY
      ])

      const owner = command.catalogOwner ?? null
      const itemsKey = orderItemsKey(command.lines, {
        catalogResellerId: owner?.id,
        couponCode: command.couponCode,
        ruleIds: (command.appliedRules ?? []).map((r) => r.ruleId)
      })
      const existing = await this.findRecent(manager, command, itemsKey)
      if (existing) return { ...existing, reused: true }

      const candidates =
        !owner && command.customerCoords
          ? await this.findCandidates(manager, command, command.customerCoords)
          : []
      let choice = pickResellerByCoverage(candidates, command.tieBandKm)
      // telefone que não vira número de WhatsApp: a administração atende
      if (choice && !normalizeWhatsapp(choice.candidate.phone)) choice = null

      if (choice) {
        // trava a linha da escolhida (corrige edições concorrentes de `users`)
        await manager.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [
          choice.candidate.id
        ])
      }

      // o instante vem depois do lock: a marca nunca anda para trás
      const now = new Date()
      // carrinho alterado: o NEW anterior da cliente, ainda sem WhatsApp aberto,
      // expira. Só no mesmo canal (geral, ou o link desta dona).
      await manager.query(
        `UPDATE orders SET status = 'EXPIRED', updated_at = $4
          WHERE customer_id = $1 AND status = 'NEW' AND wa_opened_at IS NULL
            AND created_at >= $3 AND items_key <> $2
            AND ${
              owner
                ? `assigned_by = 'CATALOG_LINK' AND reseller_id = $5`
                : `assigned_by <> 'CATALOG_LINK'`
            }`,
        [
          command.customerId,
          itemsKey,
          new Date(now.getTime() - command.idempotencyWindowMs),
          now,
          ...(owner ? [owner.id] : [])
        ]
      )
      const code = await this.uniqueCode(manager)
      const rows: OrderRow[] = await manager.query(
        `INSERT INTO orders (id, code, customer_id, reseller_id, items_key,
                            assigned_by, distance_km, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'NEW', $8, $8)
         RETURNING id, code, customer_id, reseller_id, assigned_by,
                   distance_km, status, wa_opened_at, contacted_at, created_at,
                   updated_at, migrated`,
        [
          randomUUID(),
          code,
          command.customerId,
          owner?.id ?? choice?.candidate.id ?? null,
          itemsKey,
          owner
            ? OrderAssignedBy.CATALOG_LINK
            : (choice?.assignedBy ?? OrderAssignedBy.FALLBACK_ADMIN),
          choice ? choice.candidate.distanceKm.toFixed(2) : null,
          now
        ]
      )
      const orderId = rows[0].id
      for (const line of command.lines) {
        await manager.query(
          `INSERT INTO order_items (id, order_id, product_model_id, quantity, unit_price,
                                    base_price, promotion_id, promotion_target_id, discount)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            randomUUID(),
            orderId,
            line.productModelId,
            line.quantity,
            line.unitPrice,
            line.basePrice ?? line.unitPrice,
            line.promotionId ?? null,
            line.promotionTargetId ?? null,
            ((line.discountCents ?? 0) / 100).toFixed(2)
          ]
        )
      }
      for (const rule of command.appliedRules ?? []) {
        await manager.query(
          `INSERT INTO order_applied_rules (id, order_id, rule_id, code, name, total_discount)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            randomUUID(),
            orderId,
            rule.ruleId,
            rule.code,
            rule.name,
            rule.discount
          ]
        )
      }
      if (choice) {
        await manager.query(
          `UPDATE users SET last_order_at = $2 WHERE id = $1`,
          [choice.candidate.id, now]
        )
      }
      return {
        order: toOrder(
          rows[0],
          await this.loadItems(manager, orderId),
          await this.loadAppliedRules(manager, orderId)
        ),
        reused: false,
        resellerPhone: owner?.phone ?? choice?.candidate.phone ?? null
      }
    })
  }

  private async findRecent(
    manager: EntityManager,
    command: RouteOrderCommand,
    itemsKey: string
  ): Promise<Omit<RoutedOrder, 'reused'> | null> {
    const since = new Date(Date.now() - command.idempotencyWindowMs)
    const rows: (OrderRow & { reseller_phone: string | null })[] =
      await manager.query(
        `SELECT ${ORDER_COLUMNS}, u.phone AS reseller_phone
         FROM orders l LEFT JOIN users u ON u.id = l.reseller_id
         WHERE l.customer_id = $1 AND l.items_key = $2 AND l.created_at >= $3
           AND l.status <> 'EXPIRED'
         ORDER BY l.created_at DESC LIMIT 1`,
        [command.customerId, itemsKey, since]
      )
    if (rows.length === 0) return null
    return {
      order: toOrder(
        rows[0],
        await this.loadItems(manager, rows[0].id),
        await this.loadAppliedRules(manager, rows[0].id)
      ),
      resellerPhone: rows[0].reseller_phone
    }
  }

  private async loadItems(
    manager: Pick<EntityManager, 'query'>,
    orderId: string
  ): Promise<OrderItem[]> {
    const rows: ItemRow[] = await manager.query(
      `SELECT id, order_id, product_model_id, quantity, unit_price, availability, retired_quantity,
              base_price, promotion_id, promotion_target_id, discount, confirmed_discount
         FROM order_items WHERE order_id = $1 ORDER BY id`,
      [orderId]
    )
    return rows.map(toItem)
  }

  private async loadAppliedRules(
    manager: Pick<EntityManager, 'query'>,
    orderId: string
  ): Promise<OrderAppliedRule[]> {
    const rows: {
      code: string | null
      name: string
      total_discount: string
      rule_id: UUID | null
      id: string
      confirmed_discount: string | null
    }[] = await manager.query(
      `SELECT id, code, name, total_discount, rule_id, confirmed_discount FROM order_applied_rules
          WHERE order_id = $1 ORDER BY name, id`,
      [orderId]
    )
    return rows.map(
      (r) =>
        new OrderAppliedRule(
          r.code,
          r.name,
          Number(r.total_discount).toFixed(2),
          r.rule_id,
          r.id,
          r.confirmed_discount === null
            ? null
            : Number(r.confirmed_discount).toFixed(2)
        )
    )
  }

  /**
   * Candidatas: revendedora ativa, com opt-in e coordenadas, dentro do raio e
   * com cobertura > 0, onde cobertura = soma, por modelo do carrinho, de
   * min(quantidade pedida, peças ASSIGNED dela, não vendidas). A caixa
   * envolvente (BETWEEN em lat/lng) reduz as linhas; depois vem o Haversine em
   * SQL (asin(sqrt) com LEAST(1, ...) para não estourar por arredondamento).
   * `radius_km` e `tie_band_km` chegam lidos do banco a cada pedido.
   */
  private async findCandidates(
    manager: EntityManager,
    command: RouteOrderCommand,
    at: { lat: number; lng: number }
  ): Promise<RouteCandidate[]> {
    const rows: {
      id: string
      phone: string
      last_order_at: Date | null
      distance_km: number
      coverage: number
    }[] = await manager.query(
      `SELECT c.id, c.phone, c.last_order_at, c.distance_km, c.coverage FROM (
         SELECT u.id, u.phone, u.last_order_at,
                ${HAVERSINE_KM_SQL} AS distance_km,
                (SELECT COALESCE(SUM(LEAST(w.qty, h.n)), 0)::int
                   FROM jsonb_to_recordset($9::jsonb) AS w(model_id uuid, qty int)
                   CROSS JOIN LATERAL (
                     SELECT COUNT(*)::int AS n
                       FROM inventory_products ip
                       JOIN products p ON p.id = ip.product_id
                      WHERE ip.reseller_id = u.id AND p.model_id = w.model_id
                        AND p.status = $10
                   ) h) AS coverage
         FROM users u
         WHERE ${RESELLER_IN_BOX_SQL}
       ) c
       WHERE c.distance_km <= $11::float8 AND c.coverage > 0
       ORDER BY c.distance_km, c.id
       LIMIT ${MAX_CANDIDATES}`,
      [
        ...geoParams(at, command.radiusKm),
        // duas linhas do mesmo modelo (promoção + preço normal) contam uma vez, com a soma
        JSON.stringify(
          [
            ...command.lines
              .reduce((acc, l) => {
                acc.set(
                  l.productModelId,
                  (acc.get(l.productModelId) ?? 0) + l.quantity
                )
                return acc
              }, new Map<string, number>())
              .entries()
          ].map(([model_id, qty]) => ({ model_id, qty }))
        ),
        ProductStatus.ASSIGNED,
        command.radiusKm
      ]
    )
    return rows.map((r) => ({
      id: r.id,
      phone: r.phone,
      lastOrderAt: r.last_order_at,
      distanceKm: Number(r.distance_km),
      coverage: Number(r.coverage)
    }))
  }

  /** Sorteia até achar um código livre (o índice único é a rede de segurança). */
  private async uniqueCode(manager: EntityManager): Promise<string> {
    for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) {
      const code = generateOrderCode()
      const taken = await manager.query(
        `SELECT 1 FROM orders WHERE code = $1 LIMIT 1`,
        [code]
      )
      if (taken.length === 0) return code
    }
    throw new Error('Não foi possível gerar um código de pedido único')
  }

  async findModelsBySlugs(
    slugs: string[]
  ): Promise<{ slug: string; modelId: UUID; name: string }[]> {
    if (slugs.length === 0) return []
    const rows: { slug: string; id: UUID; name: string }[] =
      await this.dataSource.query(
        `SELECT slug, id, name FROM product_models WHERE slug = ANY($1::text[])`,
        [slugs]
      )
    return rows.map((r) => ({ slug: r.slug, modelId: r.id, name: r.name }))
  }

  async findById(id: string): Promise<Order | null> {
    const rows: OrderRow[] = await this.dataSource.query(
      `SELECT ${ORDER_COLUMNS} FROM orders l WHERE l.id = $1`,
      [id]
    )
    return rows[0]
      ? toOrder(
          rows[0],
          await this.loadItems(this.dataSource, rows[0].id),
          await this.loadAppliedRules(this.dataSource, rows[0].id)
        )
      : null
  }

  async findDetail(id: string): Promise<OrderDetailRecord | null> {
    const rows: (OrderRow & {
      customer_name: string
      customer_phone: string | null
    })[] = await this.dataSource.query(
      `SELECT ${ORDER_COLUMNS}, c.name AS customer_name, c.phone AS customer_phone
         FROM orders l JOIN customers c ON c.id = l.customer_id
        WHERE l.id = $1`,
      [id]
    )
    const row = rows[0]
    if (!row) return null
    const itemRows: (ItemRow & {
      model_name: string
      promotion_name: string | null
    })[] = await this.dataSource.query(
      `SELECT oi.id, oi.order_id, oi.product_model_id, oi.quantity, oi.unit_price,
                oi.availability, oi.retired_quantity, oi.base_price, oi.promotion_id,
                oi.promotion_target_id, oi.discount, oi.confirmed_discount, pm.name AS model_name, pr.name AS promotion_name
           FROM order_items oi JOIN product_models pm ON pm.id = oi.product_model_id
           LEFT JOIN promotions pr ON pr.id = oi.promotion_id
          WHERE oi.order_id = $1
          ORDER BY pm.name, oi.id`,
      [id]
    )
    return {
      order: toOrder(
        row,
        itemRows.map(toItem),
        await this.loadAppliedRules(this.dataSource, row.id)
      ),
      customerId: row.customer_id,
      customerName: row.customer_name,
      customerPhone: row.customer_phone,
      itemNames: Object.fromEntries(
        itemRows.map((r) => [r.product_model_id, r.model_name])
      ),
      promotionNames: Object.fromEntries(
        itemRows
          .filter((r) => r.promotion_id && r.promotion_name)
          .map((r) => [r.promotion_id, r.promotion_name])
      )
    }
  }

  async setItemAvailability(
    orderId: string,
    itemId: string,
    availability: OrderItemAvailability
  ): Promise<boolean> {
    const result: unknown = await this.dataSource.query(
      `UPDATE order_items SET availability = $3 WHERE id = $2 AND order_id = $1`,
      [orderId, itemId, availability]
    )
    return this.affected(result) > 0
  }

  async nearbyHolders(query: NearbyHolderQuery): Promise<NearbyHolderRow[]> {
    if (query.modelIds.length === 0) return []
    const customer: {
      lat: string | number | null
      lng: string | number | null
    }[] = await this.dataSource.query(
      `SELECT lat, lng FROM customers WHERE id = $1`,
      [query.customerId]
    )
    const lat = customer[0]?.lat
    const lng = customer[0]?.lng
    if (
      lat === null ||
      lat === undefined ||
      lng === null ||
      lng === undefined
    ) {
      return []
    }
    const at = { lat: Number(lat), lng: Number(lng) }
    const rows: { model_id: UUID; name: string; units: number }[] =
      await this.dataSource.query(
        `SELECT h.model_id, near.name, h.units FROM (
           SELECT u.id,
                  COALESCE(NULLIF(TRIM(CONCAT(u.name, ' ', u.surname)), ''), 'Revendedora') AS name,
                  ${HAVERSINE_KM_SQL} AS distance_km
             FROM users u
            WHERE ${RESELLER_IN_BOX_SQL}
              AND ($12::uuid IS NULL OR u.id <> $12::uuid)
         ) near
         CROSS JOIN LATERAL (
           SELECT p.model_id, COUNT(*)::int AS units
             FROM inventory_products ip
             JOIN products p ON p.id = ip.product_id
            WHERE ip.reseller_id = near.id AND p.status = $10
              AND p.model_id = ANY($9::uuid[])
            GROUP BY p.model_id
         ) h
         WHERE near.distance_km <= $11::float8
         ORDER BY h.model_id, near.distance_km, near.id
         LIMIT ${MAX_CANDIDATES}`,
        [
          ...geoParams(at, query.radiusKm),
          query.modelIds,
          ProductStatus.ASSIGNED,
          query.radiusKm,
          query.excludeResellerId
        ]
      )
    return rows.map((r) => ({
      modelId: r.model_id,
      resellerName: r.name,
      units: Number(r.units)
    }))
  }

  async transition(
    id: string,
    from: OrderStatus,
    to: OrderStatus,
    now: Date
  ): Promise<Order | null> {
    // contacted_at guarda só a PRIMEIRA ida a CONTACTED (KPI de tempo até o contato)
    const rows: OrderRow[] = await this.dataSource.query(
      `UPDATE orders l
          SET status = $3::varchar,
              contacted_at = CASE WHEN $3::varchar = 'CONTACTED' THEN COALESCE(l.contacted_at, $4)
                                  ELSE l.contacted_at END,
              updated_at = $4
        WHERE l.id = $1 AND l.status = $2
        RETURNING ${ORDER_COLUMNS}`,
      [id, from, to, now]
    )
    // UPDATE ... RETURNING do pg devolve [linhas, contagem] em alguns drivers
    const list = Array.isArray(rows[0])
      ? (rows[0] as unknown as OrderRow[])
      : rows
    return list[0] ? toOrder(list[0]) : null
  }

  async findProductModelIds(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map()
    const rows: { id: string; model_id: string }[] =
      await this.dataSource.query(
        `SELECT id, model_id FROM products WHERE id = ANY($1::uuid[])`,
        [ids]
      )
    return new Map(rows.map((r) => [r.id, r.model_id]))
  }

  async findModelCategories(modelIds: string[]): Promise<Map<string, string>> {
    if (modelIds.length === 0) return new Map()
    const rows: { id: string; category_id: string }[] =
      await this.dataSource.query(
        `SELECT id, category_id FROM product_models WHERE id = ANY($1::uuid[])`,
        [modelIds]
      )
    return new Map(rows.map((r) => [r.id, r.category_id]))
  }

  async confirm(
    id: string,
    from: OrderStatus,
    now: Date,
    priceKeptReason: string | null,
    retired: { itemId: string; quantity: number }[]
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const result: unknown = await manager.query(
        `UPDATE orders
            SET status = 'CONFIRMED', confirmed_at = $3, price_kept_reason = $4,
                updated_at = $3
          WHERE id = $1 AND status = $2`,
        [id, from, now, priceKeptReason]
      )
      if (this.affected(result) === 0) return false
      await this.writeRetired(manager, id, retired)
      return true
    })
  }

  async revertConfirmation(
    id: string,
    previous: OrderStatus,
    retiredBefore: { itemId: string; quantity: number }[]
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const result: unknown = await manager.query(
        `UPDATE orders
            SET status = $2, confirmed_at = NULL, price_kept_reason = NULL,
                updated_at = $3
          WHERE id = $1 AND status = 'CONFIRMED'`,
        [id, previous, new Date()]
      )
      if (this.affected(result) === 0) return false
      await this.writeRetired(manager, id, retiredBefore)
      await manager.query(
        `UPDATE order_items SET confirmed_discount = NULL WHERE order_id = $1`,
        [id]
      )
      await manager.query(
        `UPDATE order_applied_rules SET confirmed_discount = NULL WHERE order_id = $1`,
        [id]
      )
      return true
    })
  }

  async saveConfirmedOutcome(
    id: string,
    items: { itemId: string; discount: string }[],
    rules: { id: string; discount: string }[]
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      for (const i of items) {
        await manager.query(
          `UPDATE order_items SET confirmed_discount = $3 WHERE id = $2 AND order_id = $1`,
          [id, i.itemId, i.discount]
        )
      }
      for (const r of rules) {
        await manager.query(
          `UPDATE order_applied_rules SET confirmed_discount = $3 WHERE id = $2 AND order_id = $1`,
          [id, r.id, r.discount]
        )
      }
    })
  }

  private async writeRetired(
    manager: EntityManager,
    orderId: string,
    retired: { itemId: string; quantity: number }[]
  ): Promise<void> {
    for (const r of retired) {
      await manager.query(
        `UPDATE order_items SET retired_quantity = $3 WHERE id = $2 AND order_id = $1`,
        [orderId, r.itemId, r.quantity]
      )
    }
  }

  async markWaOpened(
    code: string,
    customerId: UUID,
    now: Date
  ): Promise<boolean> {
    const result: unknown = await this.dataSource.query(
      // COALESCE: a primeira marca vence, repetir não regrava
      `UPDATE orders SET wa_opened_at = COALESCE(wa_opened_at, $3)
        WHERE code = $1 AND customer_id = $2`,
      [code, customerId, now]
    )
    return this.affected(result) > 0
  }

  async pageForReseller(
    resellerId: UUID,
    page: number,
    limit: number,
    status?: OrderStatus
  ): Promise<{ items: ResellerOrderRow[]; total: number }> {
    // o status entra como parâmetro ($2); sem ele a cláusula some
    const statusClause = status ? 'AND l.status = $2' : ''
    const base: unknown[] = status ? [resellerId, status] : [resellerId]
    const total: { n: string }[] = await this.dataSource.query(
      `SELECT COUNT(*) AS n FROM orders l WHERE l.reseller_id = $1 ${statusClause}`,
      base
    )
    const rows: ({
      id: string
      code: string
      status: string
      created_at: Date
      customer_name: string
      customer_phone: string | null
    } & SummaryRow)[] = await this.dataSource.query(
      `SELECT l.id, l.code, ${SUMMARY_COLUMNS_SQL}, l.status, l.created_at,
              c.name AS customer_name, c.phone AS customer_phone
         FROM orders l
         JOIN customers c ON c.id = l.customer_id
        WHERE l.reseller_id = $1 ${statusClause}
        ORDER BY l.created_at DESC, l.id
        LIMIT $${base.length + 1} OFFSET $${base.length + 2}`,
      [...base, limit, (page - 1) * limit]
    )
    return {
      total: Number(total[0]?.n ?? 0),
      items: rows.map((r) => ({
        id: r.id,
        code: r.code,
        ...toSummary(r),
        status: r.status as OrderStatus,
        createdAt: r.created_at,
        customerName: r.customer_name,
        customerPhone: r.customer_phone
      }))
    }
  }

  async pageForAdmin(
    filter: AdminOrderFilter
  ): Promise<{ items: AdminOrderRow[]; total: number }> {
    const params: unknown[] = []
    const where: string[] = []
    const add = (sql: string, value: unknown) => {
      params.push(value)
      where.push(sql.replace('?', `$${params.length}`))
    }
    if (filter.status) add('l.status = ?', filter.status)
    if (filter.resellerId) add('l.reseller_id = ?', filter.resellerId)
    if (filter.start) add('l.created_at >= ?', filter.start)
    if (filter.end) add('l.created_at <= ?', filter.end)
    const pattern = toLikePattern(filter.search)
    if (pattern) {
      params.push(pattern)
      const n = `$${params.length}`
      where.push(
        `(l.code ILIKE ${n} ESCAPE '\\' OR EXISTS (SELECT 1 FROM order_items oi JOIN product_models pm ON pm.id = oi.product_model_id WHERE oi.order_id = l.id AND pm.name ILIKE ${n} ESCAPE '\\') OR c.name ILIKE ${n} ESCAPE '\\')`
      )
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
    // ordem vinda de lista fechada (nunca texto do usuário no SQL)
    const orderBy =
      filter.sort === 'status'
        ? `CASE l.status WHEN 'NEW' THEN 0 WHEN 'CONTACTED' THEN 1 WHEN 'CONFIRMED' THEN 2 WHEN 'LOST' THEN 3 ELSE 4 END,
           l.created_at DESC, l.id`
        : 'l.created_at DESC, l.id'

    const total: { n: string }[] = await this.dataSource.query(
      `SELECT COUNT(*) AS n
         FROM orders l
         JOIN customers c ON c.id = l.customer_id
         ${clause}`,
      params
    )
    const rows: ({
      id: string
      code: string
      status: string
      assigned_by: string
      distance_km: string | number | null
      reseller_id: string | null
      reseller_name: string | null
      created_at: Date
      contacted_at: Date | null
      wa_opened_at: Date | null
      customer_id: string
      customer_name: string
      customer_email: string | null
      customer_cpf_mask: string | null
    } & SummaryRow)[] = await this.dataSource.query(
      `SELECT l.id, l.code, ${SUMMARY_COLUMNS_SQL}, l.status, l.reseller_id,
              l.assigned_by, l.distance_km,
              NULLIF(TRIM(CONCAT(u.name, ' ', u.surname)), '') AS reseller_name,
              l.created_at, l.contacted_at, l.wa_opened_at,
              c.id AS customer_id, c.name AS customer_name,
              c.email AS customer_email, c.cpf_mask AS customer_cpf_mask
         FROM orders l
         JOIN customers c ON c.id = l.customer_id
         LEFT JOIN users u ON u.id = l.reseller_id
         ${clause}
        ORDER BY ${orderBy}
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, filter.limit, (filter.page - 1) * filter.limit]
    )
    return {
      total: Number(total[0]?.n ?? 0),
      items: rows.map((r) => ({
        id: r.id,
        code: r.code,
        ...toSummary(r),
        status: r.status as OrderStatus,
        assignedTo: r.reseller_id ? 'RESELLER' : 'ADMIN',
        assignedBy: r.assigned_by as OrderAssignedBy,
        distanceKm: r.distance_km === null ? null : Number(r.distance_km),
        resellerId: r.reseller_id,
        resellerName: r.reseller_name,
        createdAt: r.created_at,
        contactedAt: r.contacted_at,
        waOpenedAt: r.wa_opened_at,
        customerId: r.customer_id,
        customerName: r.customer_name,
        customerEmail: r.customer_email,
        customerCpfMask: r.customer_cpf_mask
      }))
    }
  }

  async expireStale(before: Date, now: Date): Promise<number> {
    const result: unknown = await this.dataSource.query(
      `UPDATE orders SET status = 'EXPIRED', updated_at = $2
        WHERE status = 'NEW' AND created_at < $1`,
      [before, now]
    )
    return this.affected(result)
  }

  async deleteOlderThan(before: Date): Promise<number> {
    const result: unknown = await this.dataSource.query(
      `DELETE FROM orders WHERE created_at < $1`,
      [before]
    )
    return this.affected(result)
  }

  /**
   * `DataSource.query` do TypeORM com `pg` devolve, para UPDATE/DELETE sem
   * RETURNING, `[linhas, contagem]`; com RETURNING, as linhas. Normaliza.
   */
  private affected(result: unknown): number {
    if (Array.isArray(result)) {
      if (result.length === 2 && typeof result[1] === 'number') return result[1]
      return result.length
    }
    return 0
  }
}
