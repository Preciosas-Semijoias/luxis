'use client'

import { Check } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useCampaignPalettes } from '@/hooks/use-campaigns'
import { cn } from '@/lib/utils'

const SWATCH_TOKENS = ['primary', 'secondary', 'background', 'text'] as const

type Props = {
  value: string
  onChange: (key: string) => void
  id?: string
  disabled?: boolean
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

/** Paleta da campanha: catálogo fechado vindo do servidor, com amostras das cores. */
export function PalettePicker({ value, onChange, disabled, ...aria }: Props) {
  const t = useTranslations('Campaigns.paletteField')
  const { data: palettes, isLoading } = useCampaignPalettes()

  if (isLoading) {
    return <p className="text-muted-foreground text-sm">{t('loading')}</p>
  }
  return (
    <div
      role="radiogroup"
      aria-label={t('label')}
      className="grid grid-cols-2 gap-2 sm:grid-cols-3"
      {...aria}
    >
      {(palettes ?? []).map((palette) => {
        const selected = palette.key === value
        return (
          <button
            key={palette.key}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={palette.label}
            disabled={disabled}
            onClick={() => onChange(palette.key)}
            className={cn(
              'flex min-h-11 flex-col gap-2 rounded-lg border p-2 text-left text-sm transition-colors',
              selected
                ? 'border-primary ring-primary/30 ring-2'
                : 'hover:bg-muted/50'
            )}
          >
            <span className="flex h-6 overflow-hidden rounded border">
              {SWATCH_TOKENS.map((token) => (
                <span
                  key={token}
                  data-swatch={token}
                  className="flex-1"
                  style={{ backgroundColor: palette.tokens[token] }}
                />
              ))}
            </span>
            <span className="flex items-center justify-between gap-1">
              <span className="truncate">{palette.label}</span>
              {selected && <Check className="size-4 shrink-0" />}
            </span>
          </button>
        )
      })}
    </div>
  )
}
