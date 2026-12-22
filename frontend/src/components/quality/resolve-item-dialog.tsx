'use client'

import { tagOf } from '@/lib/serial'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import type { QualityOccurrenceDto, ResolveDispatchItemDto } from '@/api/model'
import { QualityOutcome } from '@/api/model'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useFormatters } from '@/lib/use-formatters'
import { type ResolveError, validateResolve } from '@/lib/quality'

const OUTCOMES: QualityOutcome[] = [
  'REBATHED',
  'EXCHANGED',
  'REFUNDED',
  'UNRESOLVED_LOSS'
]

/** Confere uma peça da remessa: rebanhada, trocada, reembolsada ou sem resolução. */
export function ResolveItemDialog({
  isOpen,
  occurrence,
  busy,
  onClose,
  onSubmit
}: {
  isOpen: boolean
  occurrence: QualityOccurrenceDto | null
  busy?: boolean
  onClose: () => void
  /** Rejeitar a promessa mantém o diálogo aberto com o que foi digitado; só o sucesso fecha. */
  onSubmit: (
    occurrenceId: string,
    dto: ResolveDispatchItemDto
  ) => Promise<unknown> | void
}) {
  const t = useTranslations('QualityResolve')
  const tOutcome = useTranslations('QualityOccurrences.outcomes')
  const f = useFormatters()
  const [outcome, setOutcome] = useState<QualityOutcome>('REBATHED')
  const [rebathCost, setRebathCost] = useState('')
  const [refundAmount, setRefundAmount] = useState('')
  const [error, setError] = useState<ResolveError | null>(null)

  if (!occurrence) return null
  const max = f.currency(occurrence.unitCost)

  const close = () => {
    setOutcome('REBATHED')
    setRebathCost('')
    setRefundAmount('')
    setError(null)
    onClose()
  }

  const submit = async () => {
    const result = validateResolve({
      outcome,
      rebathCost,
      refundAmount,
      unitCost: occurrence.unitCost
    })
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError(null)
    try {
      await onSubmit(occurrence.id, result.dto)
      close()
    } catch {
      // O aviso de erro já saiu no toast do hook; o diálogo fica como está.
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t('title', { serial: tagOf(occurrence.serialNumber) })}
          </DialogTitle>
          <DialogDescription>
            {t('description', {
              model: occurrence.modelName,
              supplier: occurrence.supplierName,
              cost: max
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label id="resolve-outcome">{t('outcome')}</Label>
            <RadioGroup
              aria-labelledby="resolve-outcome"
              value={outcome}
              onValueChange={(value) => {
                setOutcome(value as QualityOutcome)
                setError(null)
              }}
            >
              {OUTCOMES.map((item) => (
                <div key={item} className="flex items-center gap-2">
                  <RadioGroupItem value={item} id={`resolve-${item}`} />
                  <Label htmlFor={`resolve-${item}`}>{tOutcome(item)}</Label>
                </div>
              ))}
            </RadioGroup>
            <p className="text-muted-foreground text-xs">
              {t(`hints.${outcome}`)}
            </p>
          </div>

          {outcome === 'REBATHED' && (
            <div className="space-y-1.5">
              <Label htmlFor="resolve-rebath">{t('rebathCost')}</Label>
              <Input
                id="resolve-rebath"
                inputMode="decimal"
                placeholder="0,00"
                value={rebathCost}
                onChange={(event) => setRebathCost(event.target.value)}
              />
            </div>
          )}

          {outcome === 'REFUNDED' && (
            <div className="space-y-1.5">
              <Label htmlFor="resolve-refund">{t('refundAmount')}</Label>
              <Input
                id="resolve-refund"
                inputMode="decimal"
                placeholder="0,00"
                aria-invalid={
                  error === 'refundRequired' ||
                  error === 'refundTooHigh' ||
                  error?.startsWith('money')
                }
                value={refundAmount}
                onChange={(event) => setRefundAmount(event.target.value)}
              />
              <p className="text-muted-foreground text-xs">
                {t('refundHint', { max })}
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-destructive text-sm">
              {t(`errors.${error}`, { max })}
            </p>
          )}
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
