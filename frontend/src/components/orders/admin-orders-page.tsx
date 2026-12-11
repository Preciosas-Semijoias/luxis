'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { AdminOrdersTable } from '@/components/orders/admin-orders-table'
import { type OrderPeriod, OrderKpis } from '@/components/orders/order-kpis'
import { KpiStripBody } from '@/components/kpi/kpi-strip'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/use-auth-store'

const PERIODS: OrderPeriod[] = ['30', '90', 'all']

/** Seletor do período dos KPIs (a tabela tem o próprio filtro de data). */
export function OrderPeriodToggle({
  value,
  onChange
}: {
  value: OrderPeriod
  onChange: (period: OrderPeriod) => void
}) {
  const t = useTranslations('AdminOrders.period')
  return (
    <div
      role="group"
      aria-label={t('label')}
      className="flex items-center gap-2 border-b px-3 py-2 md:px-4"
    >
      {PERIODS.map((period) => (
        <Button
          key={period}
          size="sm"
          variant={value === period ? 'default' : 'outline'}
          aria-pressed={value === period}
          onClick={() => onChange(period)}
        >
          {t(period)}
        </Button>
      ))}
    </div>
  )
}

/** Orders do site (só ADMIN): KPIs no topo e tabela com filtros. */
export function AdminOrdersPage() {
  const t = useTranslations('AdminOrders')
  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN')
  const [period, setPeriod] = useState<OrderPeriod>('30')

  if (!isAdmin) {
    return <p className="text-muted-foreground p-4 text-sm">{t('adminOnly')}</p>
  }

  return (
    <>
      <OrderPeriodToggle value={period} onChange={setPeriod} />
      <OrderKpis period={period} />
      <KpiStripBody>
        <AdminOrdersTable />
      </KpiStripBody>
    </>
  )
}
