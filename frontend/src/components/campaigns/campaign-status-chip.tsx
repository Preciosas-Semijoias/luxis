'use client'

import { useTranslations } from 'next-intl'
import { type CampaignStatus, campaignStatusClass } from '@/lib/campaigns'
import { cn } from '@/lib/utils'

/** Chip de estado da campanha (Agendada, Ativa, Encerrada, Arquivada). */
export function CampaignStatusChip({
  status,
  className
}: {
  status: CampaignStatus | 'ARCHIVED'
  className?: string
}) {
  const t = useTranslations('Campaigns.statuses')
  return (
    <span
      data-status={status}
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        campaignStatusClass[status],
        className
      )}
    >
      {t(status)}
    </span>
  )
}
