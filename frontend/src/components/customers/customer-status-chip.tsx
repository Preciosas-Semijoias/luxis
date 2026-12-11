'use client'

import { useTranslations } from 'next-intl'
import { type CustomerStatus, customerStatusClass } from '@/lib/customer-status'
import { cn } from '@/lib/utils'

/** Chip da situação da cliente: Antiga, Perfil pendente, Ativa, Removida. */
export function CustomerStatusChip({
  status,
  className
}: {
  status: CustomerStatus
  className?: string
}) {
  const t = useTranslations('CustomersTable.statuses')
  return (
    <span
      data-status={status}
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        customerStatusClass[status],
        className
      )}
    >
      {t(status)}
    </span>
  )
}
