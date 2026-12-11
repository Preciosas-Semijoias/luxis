import { useTranslations } from 'next-intl'

export function PromoBadge() {
  const t = useTranslations('Promotion')
  return (
    <span className="inline-block w-fit rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-background">
      {t('badge')}
    </span>
  )
}
