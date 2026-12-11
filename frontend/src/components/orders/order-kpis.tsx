'use client'

import { useMemo, useState } from 'react'
import { Building2, Inbox, Percent, Timer, Users } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { OrderKpiSummaryDto, OrdersByResellerDto } from '@/api/model'
import { KpiStat } from '@/components/kpi/kpi'
import { KpiStrip } from '@/components/kpi/kpi-strip'
import { useOrderKpiSummary, useOrdersByReseller } from '@/hooks/use-orders'
import { formatDuration } from '@/lib/orders'
import { useFormatters } from '@/lib/use-formatters'

export type OrderPeriod = '30' | '90' | 'all'

/** Lista (um cartão por revendedora) com recebidos, conversão, tempo e vendas. */
export function OrdersByResellerList({
  rows
}: {
  rows: OrdersByResellerDto[]
}) {
  const t = useTranslations('AdminOrders.kpi')
  const f = useFormatters()

  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground py-4 text-center text-sm">
        {t('byResellerEmpty')}
      </p>
    )
  }
  return (
    <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
      {rows.map((row) => (
        <li
          key={row.resellerId}
          className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border p-2 text-sm"
        >
          <span className="col-span-2 truncate font-medium">
            {row.resellerName}
          </span>
          <span className="text-muted-foreground">{t('received')}</span>
          <span className="text-right tabular">
            {f.number(row.receivedOrders)}
          </span>
          <span className="text-muted-foreground">{t('conversion')}</span>
          <span className="text-right tabular">
            {f.number(row.conversionPercent)}%
          </span>
          <span className="text-muted-foreground">{t('firstContact')}</span>
          <span className="text-right tabular">
            {formatDuration(row.avgFirstContactSeconds)}
          </span>
        </li>
      ))}
    </ul>
  )
}

type OrderKpiViewProps = {
  summary?: OrderKpiSummaryDto
  byReseller?: OrdersByResellerDto[]
  isLoading: boolean
}

/** Cartões de KPI dos orders (puro, sem rede). */
export function OrderKpiView({
  summary,
  byReseller,
  isLoading
}: OrderKpiViewProps) {
  const t = useTranslations('AdminOrders.kpi')
  const f = useFormatters()

  return (
    <KpiStrip id="orders">
      <KpiStat
        icon={Inbox}
        hint={t('total.hint')}
        info={t('total.info')}
        value={f.number(summary?.totalOrders ?? 0)}
        sub={t('total.sub', { count: summary?.soldOrders ?? 0 })}
        isLoading={isLoading}
      />
      <KpiStat
        icon={Percent}
        hint={t('conversion')}
        info={t('conversionInfo')}
        value={`${f.number(summary?.conversionPercent ?? 0)}%`}
        isLoading={isLoading}
      />
      <KpiStat
        icon={Timer}
        hint={t('firstContact')}
        info={t('firstContactInfo')}
        value={formatDuration(summary?.avgFirstContactSeconds)}
        isLoading={isLoading}
      />
      <KpiStat
        icon={Building2}
        hint={t('admin.hint')}
        info={t('admin.info')}
        value={`${f.number(summary?.adminPercent ?? 0)}%`}
        sub={t('admin.sub', { count: summary?.adminOrders ?? 0 })}
        isLoading={isLoading}
      />
      <KpiStat
        icon={Users}
        hint={t('byReseller')}
        value={f.number(byReseller?.length ?? 0)}
        sub={t('byResellerSub')}
        detailsLabel={t('byReseller')}
        details={<OrdersByResellerList rows={byReseller ?? []} />}
        isLoading={isLoading}
      />
    </KpiStrip>
  )
}

/** Início do período (ISO) ou undefined para "tudo". */
function periodStart(period: OrderPeriod, now: Date) {
  if (period === 'all') return undefined
  return new Date(now.getTime() - Number(period) * 86_400_000).toISOString()
}

export function OrderKpis({ period }: { period: OrderPeriod }) {
  const [now] = useState(() => new Date())
  const params = useMemo(() => {
    const start = periodStart(period, now)
    return start ? { start } : {}
  }, [period, now])
  const summary = useOrderKpiSummary(params)
  const byReseller = useOrdersByReseller(params)

  return (
    <OrderKpiView
      summary={summary.data}
      byReseller={byReseller.data}
      isLoading={summary.isLoading || byReseller.isLoading}
    />
  )
}
