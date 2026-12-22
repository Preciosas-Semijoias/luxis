'use client'

import { tagOf } from '@/lib/serial'
import { useTranslations } from 'next-intl'
import type { QualityOccurrenceDto } from '@/api/model'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { formatDaysAtSupplier } from '@/lib/quality'

/** Lista marcável de ocorrências abertas (para montar ou completar uma remessa). */
export function OccurrencePicker({
  occurrences,
  selected,
  onChange
}: {
  occurrences: QualityOccurrenceDto[]
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const t = useTranslations('QualityOccurrences')
  const tDispatch = useTranslations('QualityDispatch')

  if (occurrences.length === 0) {
    return (
      <p className="text-muted-foreground py-4 text-center text-sm">
        {tDispatch('noPieces')}
      </p>
    )
  }

  const toggle = (id: string, checked: boolean) =>
    onChange(checked ? [...selected, id] : selected.filter((x) => x !== id))

  return (
    <ul className="max-h-64 divide-y overflow-y-auto rounded-md border">
      {occurrences.map((occ) => {
        const days = formatDaysAtSupplier(occ.daysAtSupplier)
        return (
          <li key={occ.id} className="flex items-center gap-3 px-3 py-2">
            <Checkbox
              id={`pick-${occ.id}`}
              checked={selected.includes(occ.id)}
              onCheckedChange={(checked) => toggle(occ.id, checked === true)}
            />
            <Label htmlFor={`pick-${occ.id}`} className="flex-1 cursor-pointer">
              <span className="font-medium tabular">
                {tagOf(occ.serialNumber)}
              </span>
              <span className="text-muted-foreground ml-2 text-xs">
                {occ.modelName} · {t(`reasons.${occ.reason}`)}
                {occ.daysAtSupplier != null
                  ? ` · ${t(days.key, { count: days.count })}`
                  : ''}
              </span>
            </Label>
          </li>
        )
      })}
    </ul>
  )
}
