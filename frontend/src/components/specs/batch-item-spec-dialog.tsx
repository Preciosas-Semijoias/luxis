'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import type { BatchItemSpecDto, UpsertBatchItemSpecDto } from '@/api/model'
import { QualityConfirmDialog } from '@/components/quality/confirm-dialog'
import {
  HeavyWeightConfirm,
  MetalField,
  NeverFailsConfirm,
  NeverFailsNotice,
  NumberField
} from '@/components/specs/spec-ui'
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
import {
  type ItemSpecForm,
  agreedChanged,
  heaviestWeight,
  itemFormFrom,
  validateItemSpec,
  weightNeverFails
} from '@/lib/specs'

type Errors = Extract<
  ReturnType<typeof validateItemSpec>,
  { ok: false }
>['errors']

/**
 * Registra a conferência de um item do lote: o combinado (cópia do lote) e o
 * que veio (peso médio pesado, milésimos e metal do laudo, referência).
 */
export function BatchItemSpecDialog({
  item,
  supplierName,
  busy,
  onClose,
  onSubmit
}: {
  item: BatchItemSpecDto | null
  supplierName?: string
  busy?: boolean
  onClose: () => void
  /** Rejeitar a promessa mantém o diálogo aberto com o que foi digitado; só o sucesso fecha. */
  onSubmit: (dto: UpsertBatchItemSpecDto) => Promise<unknown> | void
}) {
  if (!item) return null
  return (
    <ItemSpecBody
      key={item.modelId}
      item={item}
      supplierName={supplierName}
      busy={busy}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  )
}

function ItemSpecBody({
  item,
  supplierName,
  busy,
  onClose,
  onSubmit
}: {
  item: BatchItemSpecDto
  supplierName?: string
  busy?: boolean
  onClose: () => void
  onSubmit: (dto: UpsertBatchItemSpecDto) => Promise<unknown> | void
}) {
  const t = useTranslations('Specs.itemDialog')
  const [form, setForm] = useState<ItemSpecForm>(() => itemFormFrom(item))
  const [errors, setErrors] = useState<Errors>({})
  const [pending, setPending] = useState<UpsertBatchItemSpecDto | null>(null)
  const [heavy, setHeavy] = useState<UpsertBatchItemSpecDto | null>(null)
  const [never, setNever] = useState<UpsertBatchItemSpecDto | null>(null)
  const set = <K extends keyof ItemSpecForm>(key: K, value: ItemSpecForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  const send = async (dto: UpsertBatchItemSpecDto) => {
    try {
      await onSubmit(dto)
      onClose()
    } catch {
      // O aviso de erro já saiu no toast do hook; o diálogo fica como está.
    }
  }

  /** Depois do peso alto confirmado: 0 g ou tolerância de 100% pedem confirmação. */
  const afterHeavy = async (dto: UpsertBatchItemSpecDto) => {
    // Só avisa do que o usuário mudou: tolerância 100% antiga e intacta não reabre o aviso.
    const weightChanged = dto.agreedWeightG !== item.agreedWeightG
    const toleranceChanged = dto.weightTolerancePct !== item.tolerancePct
    if (
      weightNeverFails(
        weightChanged ? dto.agreedWeightG : null,
        toleranceChanged ? dto.weightTolerancePct : null
      )
    ) {
      setNever(dto)
      return
    }
    await afterNever(dto)
  }

  /** Mexer no combinado de item já conferido ainda pede confirmação. */
  const afterNever = async (dto: UpsertBatchItemSpecDto) => {
    if (item.conferredAt && agreedChanged(form, item)) {
      setPending(dto)
      return
    }
    await send(dto)
  }

  const submit = async () => {
    const result = validateItemSpec(form)
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    setErrors({})
    // Peso acima de 500 g por peça costuma ser erro de vírgula: pede confirmação.
    if (
      heaviestWeight(result.dto.agreedWeightG, result.dto.measuredAvgWeightG)
    ) {
      setHeavy(result.dto)
      return
    }
    await afterHeavy(result.dto)
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('title', { model: item.modelName })}</DialogTitle>
            <DialogDescription>
              {t('description', { supplier: supplierName ?? '—' })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <NeverFailsNotice
              show={weightNeverFails(item.agreedWeightG, item.tolerancePct)}
            />
            <fieldset className="space-y-3">
              <legend className="text-muted-foreground mb-1 text-[10px] font-semibold tracking-wider uppercase">
                {t('agreedSection')}
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField
                  id="item-agreed-weight"
                  label={t('agreedWeight')}
                  value={form.agreedWeight}
                  error={errors.agreedWeight}
                  placeholder={t('weightPlaceholder')}
                  hint={t('weightHint')}
                  onChange={(value) => set('agreedWeight', value)}
                />
                <NumberField
                  id="item-agreed-plating"
                  label={t('agreedPlating')}
                  value={form.agreedPlating}
                  error={errors.agreedPlating}
                  placeholder={t('platingPlaceholder')}
                  onChange={(value) => set('agreedPlating', value)}
                />
                <MetalField
                  id="item-agreed-metal"
                  label={t('agreedMetal')}
                  value={form.agreedMetal}
                  onChange={(value) => set('agreedMetal', value)}
                />
                <NumberField
                  id="item-tolerance"
                  label={t('tolerance')}
                  value={form.tolerance}
                  error={errors.tolerance}
                  onChange={(value) => set('tolerance', value)}
                />
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="text-muted-foreground mb-1 text-[10px] font-semibold tracking-wider uppercase">
                {t('cameSection')}
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField
                  id="item-measured-weight"
                  label={t('measuredWeight')}
                  value={form.measuredWeight}
                  error={errors.measuredWeight}
                  placeholder={t('weightPlaceholder')}
                  hint={t('weightHint')}
                  onChange={(value) => set('measuredWeight', value)}
                />
                <NumberField
                  id="item-declared-plating"
                  label={t('declaredPlating')}
                  value={form.declaredPlating}
                  error={errors.declaredPlating}
                  placeholder={t('platingPlaceholder')}
                  onChange={(value) => set('declaredPlating', value)}
                />
                <MetalField
                  id="item-declared-metal"
                  label={t('declaredMetal')}
                  value={form.declaredMetal}
                  onChange={(value) => set('declaredMetal', value)}
                />
                <div className="space-y-1.5">
                  <Label htmlFor="item-report-ref">{t('reportRef')}</Label>
                  <Input
                    id="item-report-ref"
                    value={form.reportRef}
                    maxLength={120}
                    placeholder={t('reportRefPlaceholder')}
                    onChange={(event) => set('reportRef', event.target.value)}
                  />
                </div>
              </div>
            </fieldset>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button type="button" disabled={busy} onClick={submit}>
              {t('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <HeavyWeightConfirm
        weight={
          heavy
            ? heaviestWeight(heavy.agreedWeightG, heavy.measuredAvgWeightG)
            : null
        }
        busy={busy}
        onCancel={() => setHeavy(null)}
        onConfirm={() => {
          const dto = heavy
          setHeavy(null)
          if (dto) void afterHeavy(dto)
        }}
      />
      <NeverFailsConfirm
        open={!!never}
        busy={busy}
        onCancel={() => setNever(null)}
        onConfirm={() => {
          const dto = never
          setNever(null)
          if (dto) void afterNever(dto)
        }}
      />
      <QualityConfirmDialog
        open={!!pending}
        title={t('confirmTitle')}
        description={t('confirmDescription')}
        backLabel={t('back')}
        confirmLabel={t('confirm')}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const dto = pending
          setPending(null)
          if (dto) void send(dto)
        }}
      />
    </>
  )
}
