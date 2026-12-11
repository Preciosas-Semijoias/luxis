'use client'

import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ModelSupplierSpecDto } from '@/api/model'
import { DetailSection } from '@/components/data-table/detail-panel'
import { QualityConfirmDialog } from '@/components/quality/confirm-dialog'
import {
  ModelSupplierSpecDialog,
  type ModelSpecDialogTarget
} from '@/components/specs/model-supplier-spec-dialog'
import {
  SpecsEmpty,
  SpecsError,
  SpecsLoading,
  useSpecFormat
} from '@/components/specs/spec-ui'
import { SpecsGate } from '@/components/specs/specs-gate'
import { Button } from '@/components/ui/button'
import {
  useDeleteModelSupplierSpec,
  useModelSupplierSpecs,
  useUpsertModelSupplierSpec
} from '@/hooks/use-specs'
import { useGetSuppliers } from '@/hooks/use-suppliers'
import { useFormatters } from '@/lib/use-formatters'

/** Combinado por fornecedor no detalhe do modelo. Só ADMIN e ASSISTANT. */
export function ModelSupplierSpecs(props: {
  modelId: string
  modelName: string
}) {
  return (
    <SpecsGate>
      <ModelSupplierSpecsBody {...props} />
    </SpecsGate>
  )
}

function ModelSupplierSpecsBody({
  modelId,
  modelName
}: {
  modelId: string
  modelName: string
}) {
  const t = useTranslations('Specs')
  const fmt = useSpecFormat()
  const f = useFormatters()
  const query = useModelSupplierSpecs(modelId)
  const {
    data: suppliers,
    isLoading: loadingSuppliers,
    isError: suppliersError
  } = useGetSuppliers()
  const upsert = useUpsertModelSupplierSpec()
  const remove = useDeleteModelSupplierSpec()
  const [dialog, setDialog] = useState<ModelSpecDialogTarget | null>(null)
  const [removing, setRemoving] = useState<ModelSupplierSpecDto | null>(null)

  const specs = query.data ?? []
  const free = (suppliers ?? [])
    .filter(
      (supplier) => !specs.some((spec) => spec.supplierId === supplier.id)
    )
    .map((supplier) => ({ id: supplier.id, name: supplier.name.value }))

  return (
    <DetailSection
      title={t('sectionModel')}
      aside={
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={loadingSuppliers || suppliersError || free.length === 0}
          title={
            suppliersError
              ? t('model.suppliersError')
              : !loadingSuppliers && free.length === 0
                ? t('model.noSupplierLeft')
                : undefined
          }
          onClick={() => setDialog({ modelName, spec: null, suppliers: free })}
        >
          <Plus />
          {t('model.add')}
        </Button>
      }
    >
      {query.isLoading ? (
        <SpecsLoading />
      ) : query.isError ? (
        <SpecsError onRetry={() => query.refetch()} />
      ) : specs.length === 0 ? (
        <SpecsEmpty>{t('model.empty')}</SpecsEmpty>
      ) : (
        <ul className="divide-y">
          {specs.map((spec) => (
            <li key={spec.id} className="flex items-start gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">
                  {spec.supplierName}
                </div>
                <div className="text-muted-foreground text-xs">
                  {t('agreedLine', {
                    weight: fmt.weight(spec.agreedWeightG),
                    plating: fmt.plating(spec.agreedPlatingMilesimos),
                    metal: fmt.metal(spec.agreedBaseMetal),
                    tolerance: f.number(spec.weightTolerancePct)
                  })}
                </div>
              </div>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={t('model.edit', { supplier: spec.supplierName })}
                onClick={() => setDialog({ modelName, spec, suppliers: [] })}
              >
                <Pencil />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={t('model.remove', { supplier: spec.supplierName })}
                onClick={() => setRemoving(spec)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <ModelSupplierSpecDialog
        target={dialog}
        busy={upsert.isPending}
        onClose={() => setDialog(null)}
        onSubmit={(supplierId, data) =>
          upsert.mutateAsync({ modelId, supplierId, data })
        }
      />
      <QualityConfirmDialog
        open={!!removing}
        title={t('model.removeTitle')}
        description={t('model.removeDescription', {
          model: modelName,
          supplier: removing?.supplierName ?? ''
        })}
        backLabel={t('model.back')}
        confirmLabel={t('model.removeConfirm')}
        destructive
        busy={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const target = removing
          if (!target) return
          try {
            await remove.mutateAsync({ modelId, supplierId: target.supplierId })
            setRemoving(null)
          } catch {
            // O aviso de erro já saiu no toast do hook; a confirmação fica aberta.
          }
        }}
      />
    </DetailSection>
  )
}
