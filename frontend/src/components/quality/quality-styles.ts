import type { DispatchStatus, OccurrenceStatus } from '@/api/model'

/** Cores de selo das telas de Qualidade (mesmas variáveis dos demais status do admin). */
export const occurrenceStatusStyles: Record<
  OccurrenceStatus,
  { badge: string; dot: string }
> = {
  OPEN: { badge: 'bg-badge-5 text-badge-text-5', dot: 'bg-badge-text-5' },
  CLOSED: { badge: 'bg-badge-4 text-badge-text-4', dot: 'bg-badge-text-4' },
  CANCELLED: { badge: 'bg-badge-6 text-badge-text-6', dot: 'bg-badge-text-6' }
}

export const dispatchStatusStyles: Record<
  DispatchStatus,
  {
    badge: string
    dot: string
    tone: 'warning' | 'info' | 'success' | 'danger'
  }
> = {
  OPEN: {
    badge: 'bg-badge-5 text-badge-text-5',
    dot: 'bg-badge-text-5',
    tone: 'warning'
  },
  SENT: {
    badge: 'bg-badge-3 text-badge-text-3',
    dot: 'bg-badge-text-3',
    tone: 'info'
  },
  CLOSED: {
    badge: 'bg-badge-4 text-badge-text-4',
    dot: 'bg-badge-text-4',
    tone: 'success'
  },
  CANCELLED: {
    badge: 'bg-badge-6 text-badge-text-6',
    dot: 'bg-badge-text-6',
    tone: 'danger'
  }
}

export const STATUS_PILL =
  'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap'
