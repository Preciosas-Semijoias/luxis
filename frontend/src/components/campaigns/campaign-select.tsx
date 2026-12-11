'use client'

import { useTranslations } from 'next-intl'
import type { CampaignDto } from '@/api/model'
import { formControlClass } from '@/components/form'
import { useCampaignsPage } from '@/hooks/use-campaigns'
import { fitToWindow, isLinkable } from '@/lib/campaigns'
import { useFormatters } from '@/lib/use-formatters'

type Props = {
  value: string
  onChange: (id: string) => void
  /** Chamado com a campanha escolhida (ou `null` ao limpar): o formulário ajusta as datas. */
  onPick?: (campaign: CampaignDto | null) => void
  /** Nome da campanha já ligada (aparece mesmo que ela já tenha acabado). */
  currentName?: string | null
  disabled?: boolean
  id?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

/** Campanha opcional da oferta: só agendadas/ativas, mais a que já está ligada. */
export function CampaignSelect({
  value,
  onChange,
  onPick,
  currentName,
  disabled,
  ...aria
}: Props) {
  const t = useTranslations('Campaigns.select')
  const f = useFormatters()
  const { data } = useCampaignsPage({ limit: 100 })
  const items = data?.items ?? []
  const options = items.filter(isLinkable)
  const hasCurrent = !!value && options.some((c) => c.id === value)

  return (
    <select
      {...aria}
      className={formControlClass}
      disabled={disabled}
      value={value}
      onChange={(e) => {
        onChange(e.target.value)
        onPick?.(items.find((c) => c.id === e.target.value) ?? null)
      }}
    >
      <option value="">{t('none')}</option>
      {value && !hasCurrent && (
        <option value={value}>{currentName ?? t('current')}</option>
      )}
      {options.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name} ({f.date(c.startsAt)} – {f.date(c.endsAt)})
        </option>
      ))}
    </select>
  )
}

/**
 * Ao escolher a campanha, as datas da oferta (vazias ou fora da janela) viram a
 * janela da campanha; dentro dela ficam como estão. Formulário só com
 * `startsAt`/`endsAt` em `datetime-local`.
 */
export function applyCampaignWindow(
  form: {
    getValues: (name: 'startsAt' | 'endsAt') => string
    setValue: (name: 'startsAt' | 'endsAt', value: string) => void
  },
  picked: CampaignDto | null
) {
  if (!picked) return
  const fit = fitToWindow(
    { startsAt: form.getValues('startsAt'), endsAt: form.getValues('endsAt') },
    picked
  )
  if (!fit) return
  form.setValue('startsAt', fit.startsAt)
  form.setValue('endsAt', fit.endsAt)
}
