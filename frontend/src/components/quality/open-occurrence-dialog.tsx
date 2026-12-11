'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import type {
  OpenQualityOccurrenceDto,
  QualityOrigin,
  QualityReason
} from '@/api/model'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'

// "Fora do combinado" não entra aqui: só nasce do item da conferência.
const REASONS: QualityReason[] = ['DAMAGE', 'TARNISH', 'TONE_MISMATCH', 'OTHER']
const ORIGINS: QualityOrigin[] = ['ARRIVAL', 'LATER']

export type OpenOccurrenceTarget = {
  id: string
  serial: string
  modelName: string
}

/** Abre uma ocorrência de qualidade numa peça em estoque (a partir de Produtos ou do lote). */
export function OpenOccurrenceDialog({
  target,
  busy,
  onClose,
  onSubmit
}: {
  target: OpenOccurrenceTarget | null
  busy?: boolean
  onClose: () => void
  /** Rejeitar a promessa mantém o diálogo aberto com o que foi digitado; só o sucesso fecha. */
  onSubmit: (dto: OpenQualityOccurrenceDto) => Promise<unknown> | void
}) {
  const t = useTranslations('QualityOpen')
  const tReason = useTranslations('QualityOccurrences.reasons')
  const tOrigin = useTranslations('QualityOccurrences.origins')
  const [reason, setReason] = useState<QualityReason>('DAMAGE')
  const [origin, setOrigin] = useState<QualityOrigin>('ARRIVAL')
  const [note, setNote] = useState('')
  const [error, setError] = useState(false)

  if (!target) return null

  const close = () => {
    setReason('DAMAGE')
    setOrigin('ARRIVAL')
    setNote('')
    setError(false)
    onClose()
  }

  const submit = async () => {
    if (reason === 'OTHER' && !note.trim()) {
      setError(true)
      return
    }
    try {
      await onSubmit({
        productId: target.id,
        reason,
        origin,
        ...(note.trim() ? { reasonNote: note.trim() } : {})
      })
      close()
    } catch {
      // O aviso de erro já saiu no toast do hook; o diálogo fica como está.
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {t('description', {
              serial: target.serial,
              model: target.modelName
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label id="open-reason">{t('reason')}</Label>
            <RadioGroup
              aria-labelledby="open-reason"
              value={reason}
              onValueChange={(value) => {
                setReason(value as QualityReason)
                setError(false)
              }}
            >
              {REASONS.map((item) => (
                <div key={item} className="flex items-center gap-2">
                  <RadioGroupItem value={item} id={`open-reason-${item}`} />
                  <Label htmlFor={`open-reason-${item}`}>{tReason(item)}</Label>
                </div>
              ))}
            </RadioGroup>
          </div>

          <div className="space-y-2">
            <Label id="open-origin">{t('origin')}</Label>
            <RadioGroup
              aria-labelledby="open-origin"
              value={origin}
              onValueChange={(value) => setOrigin(value as QualityOrigin)}
            >
              {ORIGINS.map((item) => (
                <div key={item} className="flex items-center gap-2">
                  <RadioGroupItem value={item} id={`open-origin-${item}`} />
                  <Label htmlFor={`open-origin-${item}`}>{tOrigin(item)}</Label>
                </div>
              ))}
            </RadioGroup>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="open-note">{t('note')}</Label>
            <Textarea
              id="open-note"
              value={note}
              maxLength={500}
              placeholder={t('notePlaceholder')}
              aria-invalid={error}
              onChange={(event) => {
                setNote(event.target.value)
                setError(false)
              }}
            />
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {t('noteRequired')}
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            {t('cancel')}
          </Button>
          <Button type="button" disabled={busy} onClick={submit}>
            {t('submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
