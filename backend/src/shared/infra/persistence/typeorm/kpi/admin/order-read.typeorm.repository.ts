import { Injectable } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import {
  OrderKpiSummaryDto,
  OrdersByResellerDto
} from '@/modules/kpi/admin/application/dtos/order/order-kpi.dto'
import { OrderReadRepository } from '@/modules/kpi/admin/domain/repositories/order-read.repository'
import { ParamsDto } from '@/shared/common/dtos/params.dto'

/** Segurança: nunca devolve mais revendedoras que isto. */
const MAX_RESELLERS = 500

const percent = (part: number, whole: number): number =>
  whole === 0 ? 0 : Math.round((part / whole) * 10_000) / 100

const seconds = (value: string | number | null): number | null =>
  value === null || value === undefined ? null : Math.round(Number(value))

/**
 * KPIs de pedidos em SQL agregado (nada de lista inteira na memória).
 * Período opcional sobre `created_at`. Tempo até o primeiro contato:
 * `contacted_at - created_at`, só dos pedidos que já foram contatados.
 */
@Injectable()
export class OrderReadTypeormRepository implements OrderReadRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private period(qParams: ParamsDto): { clause: string; params: Date[] } {
    const where: string[] = []
    const params: Date[] = []
    if (qParams.start) {
      params.push(qParams.start)
      where.push(`l.created_at >= $${params.length}`)
    }
    if (qParams.end) {
      params.push(qParams.end)
      where.push(`l.created_at <= $${params.length}`)
    }
    return {
      clause: where.length ? `WHERE ${where.join(' AND ')}` : '',
      params
    }
  }

  async summary(qParams: ParamsDto): Promise<OrderKpiSummaryDto> {
    const { clause, params } = this.period(qParams)
    const rows: {
      total: string
      sold: string
      admin: string
      avg_contact: string | null
    }[] = await this.dataSource.query(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE l.status = 'CONFIRMED') AS sold,
              COUNT(*) FILTER (WHERE l.reseller_id IS NULL) AS admin,
              AVG(EXTRACT(EPOCH FROM (l.contacted_at - l.created_at)))
                FILTER (WHERE l.contacted_at IS NOT NULL) AS avg_contact
         FROM orders l ${clause}`,
      params
    )
    const r = rows[0]
    const total = Number(r?.total ?? 0)
    const sold = Number(r?.sold ?? 0)
    const admin = Number(r?.admin ?? 0)
    return {
      totalOrders: total,
      soldOrders: sold,
      conversionPercent: percent(sold, total),
      avgFirstContactSeconds: seconds(r?.avg_contact ?? null),
      adminOrders: admin,
      adminPercent: percent(admin, total)
    }
  }

  async byReseller(qParams: ParamsDto): Promise<OrdersByResellerDto[]> {
    const { clause, params } = this.period(qParams)
    const rows: {
      reseller_id: string
      reseller_name: string
      received: string
      sold: string
      avg_contact: string | null
    }[] = await this.dataSource.query(
      `SELECT u.id AS reseller_id,
              TRIM(CONCAT(u.name, ' ', u.surname)) AS reseller_name,
              COUNT(*) AS received,
              COUNT(*) FILTER (WHERE l.status = 'CONFIRMED') AS sold,
              AVG(EXTRACT(EPOCH FROM (l.contacted_at - l.created_at)))
                FILTER (WHERE l.contacted_at IS NOT NULL) AS avg_contact
         FROM orders l
         JOIN users u ON u.id = l.reseller_id
         ${clause}
        GROUP BY u.id, u.name, u.surname
        ORDER BY received DESC, reseller_name ASC
        LIMIT ${MAX_RESELLERS}`,
      params
    )
    return rows.map((r) => {
      const received = Number(r.received)
      const sold = Number(r.sold)
      return {
        resellerId: r.reseller_id,
        resellerName: r.reseller_name,
        receivedOrders: received,
        soldOrders: sold,
        conversionPercent: percent(sold, received),
        avgFirstContactSeconds: seconds(r.avg_contact)
      }
    })
  }
}
