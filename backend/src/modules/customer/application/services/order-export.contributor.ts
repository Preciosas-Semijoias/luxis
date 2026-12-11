import type { UUID } from 'crypto'
import type { DataSource } from 'typeorm'
import type { ExportContributor } from '@/modules/customer/application/services/customer-profile.service'

export interface ExportedOrder {
  code: string
  items: { name: string; quantity: number; unitPrice: string }[]
  status: string
  createdAt: string
  contactedAt: string | null
  waOpenedAt: string | null
}

interface OrderRow {
  code: string
  items: { name: string; quantity: number; unitPrice: string }[]
  status: string
  created_at: Date | string
  contacted_at: Date | string | null
  wa_opened_at: Date | string | null
}

const iso = (v: Date | string | null): string | null =>
  v === null || v === undefined ? null : new Date(v).toISOString()

/**
 * Pedidos da cliente (orders) na exportação LGPD. É dado DELA: código, peça,
 * itens (nome, quantidade e preço unitário), andamento e datas. A revendedora que recebeu (id, nome, WhatsApp) e a
 * distância são internas e NÃO entram. SQL direto para o módulo do cliente
 * não depender do módulo de pedidos.
 */
export const createOrderExportContributor = (
  dataSource: Pick<DataSource, 'query'>
): ExportContributor => ({
  key: 'orders',
  async contribute(customerId: UUID): Promise<ExportedOrder[]> {
    const rows: OrderRow[] = await dataSource.query(
      `SELECT l.code, l.status, l.created_at, l.contacted_at, l.wa_opened_at,
              COALESCE((
                SELECT json_agg(json_build_object(
                         'name', pm.name,
                         'quantity', oi.quantity,
                         'unitPrice', to_char(oi.unit_price, 'FM999999990.00')
                       ) ORDER BY pm.name)
                  FROM order_items oi
                  JOIN product_models pm ON pm.id = oi.product_model_id
                 WHERE oi.order_id = l.id
              ), '[]'::json) AS items
         FROM orders l
        WHERE l.customer_id = $1
        ORDER BY l.created_at DESC`,
      [customerId]
    )
    return rows.map((r) => ({
      code: r.code,
      items: r.items,
      status: r.status,
      createdAt: iso(r.created_at) as string,
      contactedAt: iso(r.contacted_at),
      waOpenedAt: iso(r.wa_opened_at)
    }))
  }
})
