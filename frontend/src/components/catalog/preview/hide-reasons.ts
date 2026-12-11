import { useTranslations } from 'next-intl'
import type { HideReason } from '@/lib/catalog-preview'
import { useFormatters } from '@/lib/use-formatters'

/** Texto em português do motivo pelo qual uma peça não aparece no site. */
export function useHideReasonLabel() {
  const t = useTranslations('CatalogPage.hidden.reasons')
  const f = useFormatters()
  return (reason: HideReason) =>
    reason.code === 'scheduled'
      ? t('scheduled', { date: f.dateTime(reason.date) })
      : t(reason.code)
}
