'use client'

import { useTranslations } from 'next-intl'
import { type OrderStatus, orderStatusClass } from '@/lib/orders'
import { cn } from '@/lib/utils'

/** Chip de status do order (Novo, Contatado, Vendido, Perdido, Expirado). */
export function OrderStatusChip({
  status,
  className
}: {
  status: OrderStatus
  className?: string
}) {
  const t = useTranslations('Orders.statuses')
  return (
    <span
      data-status={status}
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        orderStatusClass[status],
        className
      )}
    >
      {t(status)}
    </span>
  )
}
