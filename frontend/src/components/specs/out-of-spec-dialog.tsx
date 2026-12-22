'use client'

import { tagOf } from '@/lib/serial'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import type {
  OpenOutOfSpecOccurrencesDto,
  OpenOutOfSpecOccurrencesResultDto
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
import { Textarea } from '@/components/ui/textarea'
import { skipReasonKey } from '@/lib/specs'

export type OutOfSpecTarget = { modelName: string }

/**
 * Abre a ocorrência "Fora do combinado" para as peças em estoque do item e
 * mostra o resultado: quantas foram abertas e quais foram ignoradas, e por quê.
 */
export function OutOfSpecDialog({
  target,
  busy,
  onClose,
  onSubmit
}: {
  target: OutOfSpecTarget | null
  busy?: boolean
  onClose: () => void
  /** Rejeitar a promessa mantém o diálogo aberto com a observação; só o sucesso mostra o resultado. */
  onSubmit: (
    dto: OpenOutOfSpecOccurrencesDto
  ) => Promise<OpenOutOfSpecOccurrencesResultDto>
}) {
  const t = useTranslations('Specs.oosDialog')
  const tReason = useTranslations('Specs.skipReasons')
  const [note, setNote] = useState('')
  const [result, setResult] =
    useState<OpenOutOfSpecOccurrencesResultDto | null>(null)

  if (!target) return null

  const close = () => {
    setNote('')
    setResult(null)
    onClose()
  }

  const submit = async () => {
    try {
      setResult(await onSubmit(note.trim() ? { note: note.trim() } : {}))
    } catch {
      // O aviso de erro já saiu no toast do hook; o diálogo fica como está.
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent>
        {result ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('resultTitle')}</DialogTitle>
              <DialogDescription>{t('resultDescription')}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <p className="font-medium">
                {t('opened', { count: result.opened.length })}
              </p>
              {result.skipped.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-medium">
                    {t('skipped', { count: result.skipped.length })}
                  </p>
                  <ul className="divide-y rounded-md border">
                    {result.skipped.map((piece) => (
                      <li
                        key={piece.productId}
                        className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-1.5"
                      >
                        <span className="font-medium tabular">
                          {tagOf(piece.serialNumber)}
                        </span>
                        <span className="text-muted-foreground text-xs">
                          {tReason(skipReasonKey(piece.reason))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(result.failed ?? []).length > 0 && (
                <div className="space-y-1.5" role="alert">
                  <p className="font-medium text-destructive">
                    {t('failed', { count: result.failed.length })}
                  </p>
                  <ul className="divide-y rounded-md border border-destructive/40">
                    {result.failed.map((piece) => (
                      <li
                        key={piece.productId}
                        className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-1.5"
                      >
                        <span className="font-medium tabular">
                          {tagOf(piece.serialNumber)}
                        </span>
                        <span className="text-muted-foreground text-xs">
                          {piece.message}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" onClick={close}>
                {t('close')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t('title')}</DialogTitle>
              <DialogDescription>
                {t('description', { model: target.modelName })}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="oos-note">{t('note')}</Label>
              <Textarea
                id="oos-note"
                value={note}
                maxLength={500}
                placeholder={t('notePlaceholder')}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                {t('cancel')}
              </Button>
              <Button type="button" disabled={busy} onClick={submit}>
                {t('submit')}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
