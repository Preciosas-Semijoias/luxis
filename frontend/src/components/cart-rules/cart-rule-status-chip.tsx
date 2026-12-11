'use client'

import { useTranslations } from 'next-intl'
import { type CartRuleStatus, cartRuleStatusClass } from '@/lib/cart-rules'
import { cn } from '@/lib/utils'

/** Chip de estado da regra (Agendada, Ativa, Encerrada, Esgotada). */
export function CartRuleStatusChip({
  status,
  className
}: {
  status: CartRuleStatus
  className?: string
}) {
  const t = useTranslations('CartRules.statuses')
  return (
    <span
      data-status={status}
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        cartRuleStatusClass[status],
        className
      )}
    >
      {t(status)}
    </span>
  )
}
