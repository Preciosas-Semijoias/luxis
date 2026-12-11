'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import type {
  BaseMetal,
  ItemSpecEvaluationDto,
  ItemSpecEvaluationDtoStatus
} from '@/api/model'
import { QualityConfirmDialog } from '@/components/quality/confirm-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  BASE_METALS,
  type FieldError,
  WEIGHT_CONFIRM_G,
  criteriaRows,
  formatDeviation
} from '@/lib/specs'
import { useFormatters } from '@/lib/use-formatters'
import { cn } from '@/lib/utils'

const STATUS_STYLES: Record<ItemSpecEvaluationDtoStatus, string> = {
  WITHIN: 'bg-badge-4 text-badge-text-4',
  OUT: 'bg-badge-6 text-badge-text-6',
  NOT_CONFERRED: 'bg-muted text-muted-foreground'
}

const CRITERION_STYLES = {
  OK: 'text-muted-foreground',
  OUT: 'text-destructive font-medium',
  NO_DATA: 'text-muted-foreground italic'
} as const

/** Formatadores de peso, milésimos, metal e desvio ("sem dado" quando falta). */
export function useSpecFormat() {
  const t = useTranslations('Specs')
  const f = useFormatters()
  return {
    weight: (value: number | null | undefined) =>
      value == null ? t('noData') : `${f.number(value)} g`,
    plating: (value: number | null | undefined) =>
      value == null
        ? t('noData')
        : t('platingValue', { value: f.number(value) }),
    metal: (metal: BaseMetal | null | undefined) =>
      metal ? t(`metals.${metal}`) : t('noData'),
    deviation: (pct: number | null | undefined) =>
      pct == null ? t('noData') : formatDeviation(pct, f.locale),
    /** Desvio em módulo ("5%"): sem sinal, +5% e -5% não se anulam. */
    absDeviation: (pct: number | null | undefined) =>
      pct == null
        ? t('noData')
        : `${new Intl.NumberFormat(f.locale, { maximumFractionDigits: 1 }).format(Math.round(Math.abs(pct) * 10) / 10)}%`
  }
}

/** Selo Dentro / Fora / Sem conferência. Item sem registro nunca aparece "dentro". */
export function SpecStatusBadge({
  status
}: {
  status: ItemSpecEvaluationDtoStatus
}) {
  const t = useTranslations('Specs')
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        STATUS_STYLES[status] ?? STATUS_STYLES.NOT_CONFERRED
      )}
    >
      {t(`status.${status}`)}
    </span>
  )
}

/** Motivo por critério (peso, banho, metal): ok, fora ou sem dado. */
export function CriteriaList({
  evaluation
}: {
  evaluation: ItemSpecEvaluationDto
}) {
  const t = useTranslations('Specs')
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
      {criteriaRows(evaluation).map(({ key, state }) => (
        <li key={key} className={CRITERION_STYLES[state]}>
          {t('criterionLine', {
            criterion: t(`criteria.${key}`),
            state: t(`criterionState.${state}`)
          })}
        </li>
      ))}
    </ul>
  )
}

export function SpecsLoading() {
  const t = useTranslations('Specs')
  return (
    <div role="status" aria-busy="true" className="space-y-2 py-2">
      <span className="sr-only">{t('loading')}</span>
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  )
}

export function SpecsError({ onRetry }: { onRetry: () => void }) {
  return <ErrorState className="h-auto py-6" onRetry={onRetry} />
}

export function SpecsEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground py-6 text-center text-sm">{children}</p>
  )
}

/** Texto do erro de um campo numérico ("no máximo 3 casas decimais"). */
export function useFieldErrorText() {
  const tErrors = useTranslations('Specs.errors')
  return (error: FieldError) =>
    tErrors(error.code, { places: error.places ?? 0, max: error.max ?? 0 })
}

/** Campo numérico em pt-BR com o erro embaixo. */
export function NumberField({
  id,
  label,
  value,
  error,
  placeholder,
  hint,
  onChange
}: {
  id: string
  label: string
  value: string
  error?: FieldError
  placeholder?: string
  hint?: string
  onChange: (value: string) => void
}) {
  const errorText = useFieldErrorText()
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        aria-invalid={!!error}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && !error && (
        <p className="text-muted-foreground text-xs">{hint}</p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {errorText(error)}
        </p>
      )}
    </div>
  )
}

const NONE = 'NONE'

/** Metal-base (lista fechada) com a opção "Não informado". */
export function MetalField({
  id,
  label,
  value,
  onChange
}: {
  id: string
  label: string
  value: BaseMetal | ''
  onChange: (value: BaseMetal | '') => void
}) {
  const t = useTranslations('Specs')
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value || NONE}
        onValueChange={(next) =>
          onChange(next === NONE ? '' : (next as BaseMetal))
        }
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t('noMetal')}</SelectItem>
          {BASE_METALS.map((metal) => (
            <SelectItem key={metal} value={metal}>
              {t(`metals.${metal}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Confirmação explícita de peso acima de 500 g por peça ("Confirma 750 g por peça?"). */
export function HeavyWeightConfirm({
  weight,
  busy,
  onConfirm,
  onCancel
}: {
  /** Peso a confirmar; `null` fecha a confirmação. */
  weight: number | null
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const tHeavy = useTranslations('Specs.heavy')
  const f = useFormatters()
  return (
    <QualityConfirmDialog
      open={weight !== null}
      title={tHeavy('title', { weight: f.number(weight ?? 0) })}
      description={tHeavy('description', { limit: f.number(WEIGHT_CONFIRM_G) })}
      backLabel={tHeavy('back')}
      confirmLabel={tHeavy('confirm')}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}

/** Combinado de 0 g ou tolerância de 100%: o peso nunca reprova; pede confirmação antes de gravar. */
/**
 * Aviso fixo ao abrir um combinado que JÁ faz o peso nunca reprovar (0 g ou
 * tolerância de 100%). O diálogo de confirmação só aparece para o que o usuário
 * muda; este mostra o que já estava gravado.
 */
export function NeverFailsNotice({ show }: { show: boolean }) {
  const tNever = useTranslations('Specs.neverFails')
  if (!show) return null
  return (
    <p
      role="status"
      className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
    >
      {tNever('notice')}
    </p>
  )
}

export function NeverFailsConfirm({
  open,
  busy,
  onConfirm,
  onCancel
}: {
  open: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const tNever = useTranslations('Specs.neverFails')
  return (
    <QualityConfirmDialog
      open={open}
      title={tNever('title')}
      description={tNever('description')}
      backLabel={tNever('back')}
      confirmLabel={tNever('confirm')}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}
