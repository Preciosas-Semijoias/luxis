'use client'

import { useTranslations } from 'next-intl'
import { type PromotionStatus, promotionStatusClass } from '@/lib/promotions'
import { cn } from '@/lib/utils'

/** Chip de estado da promoção (Agendada, Ativa, Encerrada, Esgotada). */
export function PromotionStatusChip({
  status,
  className
}: {
  status: PromotionStatus
  className?: string
}) {
  const t = useTranslations('Promotions.statuses')
  return (
    <span
      data-status={status}
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        promotionStatusClass[status],
        className
      )}
    >
      {t(status)}
    </span>
  )
}
