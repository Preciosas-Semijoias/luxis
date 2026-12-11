'use client'

import { type Ref, useState } from 'react'
import { format } from 'date-fns'
import { enUS, ptBR } from 'date-fns/locale'
import { CalendarDays } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { Calendar } from '@/components/ui/calendar'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { formControlClass, formTriggerClass } from './form-input'

const VALUE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/
const pad = (n: number) => String(n).padStart(2, '0')

/** `AAAA-MM-DDTHH:mm` (o formato do `datetime-local`) → Date local, ou undefined. */
function parse(value: string): Date | undefined {
  const m = VALUE.exec(value)
  if (!m) return undefined
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  return Number.isNaN(d.getTime()) ? undefined : d
}

const toValue = (d: Date, time: string) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${time}`

type Props = {
  /** `AAAA-MM-DDTHH:mm` (hora local), o mesmo formato do `datetime-local`. */
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  placeholder?: string
  disabled?: boolean
  id?: string
  name?: string
  ref?: Ref<HTMLButtonElement>
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  className?: string
}

/**
 * Data (calendário do shadcn) + hora, no formato do `datetime-local`. Escolher
 * o dia mantém a hora já definida (00:00 se não havia valor).
 */
export function FormDateTimePicker({
  value,
  onChange,
  onBlur,
  placeholder,
  disabled,
  className,
  ref,
  ...aria
}: Props) {
  const locale = useLocale()
  const t = useTranslations('Forms')
  const [open, setOpen] = useState(false)
  const dateLocale = locale === 'en' ? enUS : ptBR
  const date = parse(value)
  const time = date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : ''

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) onBlur?.()
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={ref}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn(formTriggerClass, className)}
          {...aria}
          data-slot="form-date-time-picker"
        >
          <CalendarDays className="text-muted-foreground size-4" aria-hidden />
          <span
            className={cn(
              'min-w-0 flex-1 truncate tabular-nums',
              !date && 'text-muted-foreground'
            )}
          >
            {date
              ? format(date, 'dd/MM/yyyy HH:mm')
              : (placeholder ?? t('selectDateTime'))}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto overflow-hidden p-0" align="start">
        <Calendar
          mode="single"
          locale={dateLocale}
          selected={date}
          defaultMonth={date}
          onSelect={(next) => {
            if (next) onChange(toValue(next, time || '00:00'))
          }}
        />
        <div className="flex items-center gap-2 border-t p-3">
          <label htmlFor={`${aria.id ?? 'dt'}-time`} className="text-sm">
            {t('time')}
          </label>
          <input
            id={`${aria.id ?? 'dt'}-time`}
            type="time"
            aria-label={t('time')}
            disabled={!date}
            className={cn(formControlClass, 'w-auto')}
            value={time}
            onChange={(e) => {
              if (date && e.target.value)
                onChange(toValue(date, e.target.value))
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
