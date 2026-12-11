'use client'

import { useState } from 'react'
import { Clock } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { FormDatePicker, FormFieldLayout, FormInput } from '@/components/form'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { scheduledAt } from '@/lib/catalog-schedule'
import type { PreviewItem } from '@/lib/catalog-preview'

type ScheduleDialogProps = {
  /** Peça a agendar; null = fechado. */
  item: PreviewItem | null
  onClose: () => void
  /** Grava o agendamento; devolve false se a API recusou (o diálogo fica aberto). */
  onConfirm: (item: PreviewItem, at: Date) => Promise<boolean>
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Dia e hora iniciais: a data já agendada da peça, se houver. */
function initialOf(item: PreviewItem | null) {
  const at = item?.publishedAt ? new Date(item.publishedAt) : null
  if (at && at.getTime() > Date.now()) {
    return {
      date: at.toISOString(),
      time: `${pad(at.getHours())}:${pad(at.getMinutes())}`
    }
  }
  return { date: '', time: '09:00' }
}

/** Escolhe o dia e a hora em que uma peça fora do site entra sozinha. */
export function ScheduleDialog({
  item,
  onClose,
  onConfirm
}: ScheduleDialogProps) {
  // O conteúdo só existe com uma peça: o estado nasce a cada abertura.
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      {item && (
        <ScheduleForm
          key={item.id}
          item={item}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      )}
    </Dialog>
  )
}

function ScheduleForm({
  item,
  onClose,
  onConfirm
}: {
  item: PreviewItem
  onClose: () => void
  onConfirm: ScheduleDialogProps['onConfirm']
}) {
  const t = useTranslations('CatalogPage.hidden.schedule')
  const tf = useTranslations('CatalogAdmin')
  const initial = initialOf(item)
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit() {
    const at = scheduledAt({ scheduleDate: date, scheduleTime: time })
    if (!at) return setError(tf('scheduleNeedsDate'))
    if (at.getTime() <= Date.now()) return setError(tf('schedulePast'))
    setError(null)
    setSaving(true)
    const ok = await onConfirm(item, at)
    setSaving(false)
    if (ok) onClose()
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{t('title', { name: item.name })}</DialogTitle>
        <DialogDescription>{t('intro')}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-3">
        <FormFieldLayout label={tf('scheduleDate')} error={error ?? undefined}>
          {(ids) => (
            <FormDatePicker
              {...ids}
              value={date}
              onChange={(value) => {
                setDate(value)
                setError(null)
              }}
              captionLayout="dropdown"
            />
          )}
        </FormFieldLayout>
        <FormFieldLayout label={tf('scheduleTime')}>
          {(ids) => (
            <FormInput
              {...ids}
              type="time"
              icon={Clock}
              value={time}
              onChange={(e) => {
                setTime(e.target.value)
                setError(null)
              }}
            />
          )}
        </FormFieldLayout>
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={onClose}
        >
          {t('cancel')}
        </Button>
        <Button
          type="button"
          className="min-h-11"
          disabled={saving}
          onClick={submit}
        >
          {t('confirm')}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
