'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import type {
  BaseMetal,
  ModelSupplierSpecDto,
  UpsertModelSupplierSpecDto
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  HeavyWeightConfirm,
  MetalField,
  NeverFailsConfirm,
  NeverFailsNotice,
  NumberField
} from '@/components/specs/spec-ui'
import {
  type FieldError,
  type ModelSpecForm,
  heaviestWeight,
  numberToText,
  validateModelSpec,
  weightNeverFails
} from '@/lib/specs'

export type ModelSpecDialogTarget = {
  modelName: string
  /** Combinado existente (edição); sem ele é um combinado novo. */
  spec: ModelSupplierSpecDto | null
  /** Fornecedores ainda sem combinado (só para o combinado novo). */
  suppliers: { id: string; name: string }[]
}

/** Combinado de um modelo com um fornecedor: peso por peça, milésimos, metal e tolerância. */
export function ModelSupplierSpecDialog({
  target,
  busy,
  onClose,
  onSubmit
}: {
  target: ModelSpecDialogTarget | null
  busy?: boolean
  onClose: () => void
  /** Rejeitar a promessa mantém o diálogo aberto com o que foi digitado; só o sucesso fecha. */
  onSubmit: (
    supplierId: string,
    dto: UpsertModelSupplierSpecDto
  ) => Promise<unknown> | void
}) {
  if (!target) return null
  return (
    <Body
      key={target.spec?.id ?? 'new'}
      target={target}
      busy={busy}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  )
}

function Body({
  target,
  busy,
  onClose,
  onSubmit
}: {
  target: ModelSpecDialogTarget
  busy?: boolean
  onClose: () => void
  onSubmit: (
    supplierId: string,
    dto: UpsertModelSupplierSpecDto
  ) => Promise<unknown> | void
}) {
  const t = useTranslations('Specs.model')
  const { spec } = target
  const [supplierId, setSupplierId] = useState(spec?.supplierId ?? '')
  const [supplierError, setSupplierError] = useState(false)
  const [heavy, setHeavy] = useState<UpsertModelSupplierSpecDto | null>(null)
  const [never, setNever] = useState<UpsertModelSupplierSpecDto | null>(null)
  const [form, setForm] = useState<ModelSpecForm>({
    weight: numberToText(spec?.agreedWeightG),
    plating: numberToText(spec?.agreedPlatingMilesimos),
    metal: (spec?.agreedBaseMetal ?? '') as BaseMetal | '',
    tolerance: numberToText(spec?.weightTolerancePct)
  })
  const [errors, setErrors] = useState<
    Partial<Record<'weight' | 'plating' | 'tolerance', FieldError>>
  >({})
  const set = <K extends keyof ModelSpecForm>(
    key: K,
    value: ModelSpecForm[K]
  ) => setForm((current) => ({ ...current, [key]: value }))

  const send = async (dto: UpsertModelSupplierSpecDto) => {
    try {
      await onSubmit(supplierId, dto)
      onClose()
    } catch {
      // O aviso de erro já saiu no toast do hook; o diálogo fica como está.
    }
  }

  /** Depois do peso alto confirmado: 0 g ou tolerância de 100% ainda pedem confirmação. */
  const afterHeavy = async (dto: UpsertModelSupplierSpecDto) => {
    // Só avisa do que o usuário mudou: valor antigo e intacto não reabre o aviso.
    const weightChanged = dto.agreedWeightG !== (spec?.agreedWeightG ?? null)
    const toleranceChanged =
      dto.weightTolerancePct !== undefined &&
      dto.weightTolerancePct !== spec?.weightTolerancePct
    if (
      weightNeverFails(
        weightChanged ? dto.agreedWeightG : null,
        toleranceChanged ? dto.weightTolerancePct : null
      )
    ) {
      setNever(dto)
      return
    }
    await send(dto)
  }

  const submit = async () => {
    if (!supplierId) {
      setSupplierError(true)
      return
    }
    setSupplierError(false)
    const result = validateModelSpec(form)
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    setErrors({})
    // Peso acima de 500 g por peça costuma ser erro de vírgula: pede confirmação.
    if (heaviestWeight(result.dto.agreedWeightG)) {
      setHeavy(result.dto)
      return
    }
    await afterHeavy(result.dto)
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('dialogTitle')}</DialogTitle>
            <DialogDescription>
              {t('dialogDescription', { model: target.modelName })}
              {spec ? ` ${spec.supplierName}.` : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <NeverFailsNotice
              show={
                !!spec &&
                weightNeverFails(spec.agreedWeightG, spec.weightTolerancePct)
              }
            />
            {!spec && (
              <div className="space-y-1.5">
                <Label htmlFor="model-spec-supplier">{t('supplier')}</Label>
                {target.suppliers.length === 0 ? (
                  <p className="text-muted-foreground text-xs">
                    {t('noSupplierLeft')}
                  </p>
                ) : (
                  <Select
                    value={supplierId}
                    onValueChange={(value) => {
                      setSupplierId(value)
                      setSupplierError(false)
                    }}
                  >
                    <SelectTrigger id="model-spec-supplier" className="w-full">
                      <SelectValue placeholder={t('supplierPlaceholder')} />
                    </SelectTrigger>
                    <SelectContent>
                      {target.suppliers.map((supplier) => (
                        <SelectItem key={supplier.id} value={supplier.id}>
                          {supplier.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {supplierError && (
                  <p role="alert" className="text-destructive text-xs">
                    {t('supplierRequired')}
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <NumberField
                id="model-spec-weight"
                label={t('weight')}
                value={form.weight}
                error={errors.weight}
                hint={t('weightHint')}
                onChange={(value) => set('weight', value)}
              />
              <NumberField
                id="model-spec-plating"
                label={t('plating')}
                value={form.plating}
                error={errors.plating}
                onChange={(value) => set('plating', value)}
              />
              <MetalField
                id="model-spec-metal"
                label={t('metal')}
                value={form.metal}
                onChange={(value) => set('metal', value)}
              />
              <NumberField
                id="model-spec-tolerance"
                label={t('tolerance')}
                value={form.tolerance}
                error={errors.tolerance}
                hint={spec ? undefined : t('toleranceHint')}
                onChange={(value) => set('tolerance', value)}
              />
            </div>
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
        weight={heavy ? heaviestWeight(heavy.agreedWeightG) : null}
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
          if (dto) void send(dto)
        }}
      />
    </>
  )
}
