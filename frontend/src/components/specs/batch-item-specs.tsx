'use client'

import { useState } from 'react'
import { ClipboardCheck, Scale, ShieldAlert, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type {
  BatchItemSpecDto,
  OpenOutOfSpecOccurrencesResultDto
} from '@/api/model'
import {
  DetailField,
  DetailSection
} from '@/components/data-table/detail-panel'
import { QualityConfirmDialog } from '@/components/quality/confirm-dialog'
import { BatchItemSpecDialog } from '@/components/specs/batch-item-spec-dialog'
import {
  OutOfSpecDialog,
  type OutOfSpecTarget
} from '@/components/specs/out-of-spec-dialog'
import {
  PieceWeightDialog,
  type PieceWeightTarget
} from '@/components/specs/piece-weight-dialog'
import {
  CriteriaList,
  SpecStatusBadge,
  SpecsEmpty,
  SpecsError,
  SpecsLoading,
  useSpecFormat
} from '@/components/specs/spec-ui'
import { SpecsGate } from '@/components/specs/specs-gate'
import { Button } from '@/components/ui/button'
import {
  useBatchItemSpecs,
  useOpenOutOfSpecOccurrences,
  useSetProductMeasuredWeight,
  useUpsertBatchItemSpec
} from '@/hooks/use-specs'
import { useFormatters } from '@/lib/use-formatters'

export type SpecPiece = {
  id: string
  serialNumber: string
  modelId: string
  /** Peça nascida de troca: fora da conferência, não se pesa. */
  exchangeBorn?: boolean
  /** Peso próprio da peça em gramas (texto do backend); nulo ou ausente = sem peso próprio. */
  measuredWeightG?: string | null
}

/**
 * Conferência da chegada, por item do lote (lote × modelo): combinado, o que
 * veio, selo dentro/fora/sem conferência e as ações (conferir, pesar peça,
 * abrir ocorrência). Só ADMIN e ASSISTANT.
 */
export function BatchItemSpecs(props: {
  batchId: string
  supplierName?: string
  pieces: SpecPiece[]
}) {
  return (
    <SpecsGate>
      <BatchItemSpecsBody {...props} />
    </SpecsGate>
  )
}

function BatchItemSpecsBody({
  batchId,
  supplierName,
  pieces
}: {
  batchId: string
  supplierName?: string
  pieces: SpecPiece[]
}) {
  const t = useTranslations('Specs')
  const fmt = useSpecFormat()
  const f = useFormatters()
  const query = useBatchItemSpecs(batchId)
  const upsert = useUpsertBatchItemSpec()
  const weigh = useSetProductMeasuredWeight()
  const openOutOfSpec = useOpenOutOfSpecOccurrences()
  const [editing, setEditing] = useState<BatchItemSpecDto | null>(null)
  const [weighing, setWeighing] = useState<
    (PieceWeightTarget & { modelId: string }) | null
  >(null)
  const [removing, setRemoving] = useState<{
    productId: string
    serialNumber: string
  } | null>(null)
  const [outOfSpec, setOutOfSpec] = useState<
    (OutOfSpecTarget & { modelId: string }) | null
  >(null)

  const items = query.data ?? []
  const piecesOf = (modelId: string) =>
    pieces.filter((piece) => piece.modelId === modelId && !piece.exchangeBorn)

  return (
    <DetailSection title={t('sectionBatch')}>
      {query.isLoading ? (
        <SpecsLoading />
      ) : query.isError ? (
        <SpecsError onRetry={() => query.refetch()} />
      ) : items.length === 0 ? (
        <SpecsEmpty>{t('batchEmpty')}</SpecsEmpty>
      ) : (
        <>
          <p className="text-muted-foreground pb-2 text-xs">{t('batchHint')}</p>
          <ul className="divide-y">
            {items.map((item) => {
              const evaluation = item.evaluation
              const itemPieces = piecesOf(item.modelId)
              const weighed = itemPieces.filter(
                (piece) =>
                  piece.measuredWeightG != null && piece.measuredWeightG !== ''
              )
              const showEffective =
                item.effectiveAvgWeightG != null &&
                item.effectiveAvgWeightG !== item.measuredAvgWeightG
              return (
                <li key={item.modelId} className="space-y-2 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-medium">
                        {item.modelName}
                      </h3>
                      <p className="text-muted-foreground text-xs">
                        {item.pieceCount === 0
                          ? t('noCountablePieces')
                          : t('pieces', { count: item.pieceCount })}
                      </p>
                    </div>
                    <SpecStatusBadge status={evaluation.status} />
                  </div>

                  {evaluation.status !== 'NOT_CONFERRED' && (
                    <CriteriaList evaluation={evaluation} />
                  )}

                  <div>
                    <DetailField
                      label={t('agreed')}
                      value={t('agreedLine', {
                        weight: fmt.weight(item.agreedWeightG),
                        plating: fmt.plating(item.agreedPlatingMilesimos),
                        metal: fmt.metal(item.agreedBaseMetal),
                        tolerance: f.number(item.tolerancePct)
                      })}
                    />
                    <DetailField
                      label={t('measuredWeight')}
                      value={fmt.weight(item.measuredAvgWeightG)}
                    />
                    {showEffective && (
                      <DetailField
                        label={t('effectiveWeight')}
                        value={fmt.weight(item.effectiveAvgWeightG)}
                      />
                    )}
                    <DetailField
                      label={t('deviation')}
                      value={fmt.deviation(evaluation.weightDeviationPct)}
                    />
                    <DetailField
                      label={t('declaredPlating')}
                      value={fmt.plating(item.declaredPlatingMilesimos)}
                    />
                    <DetailField
                      label={t('declaredMetal')}
                      value={fmt.metal(item.declaredBaseMetal)}
                    />
                    {item.reportRef && (
                      <DetailField label={t('report')} value={item.reportRef} />
                    )}
                  </div>

                  {weighed.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs font-medium">{t('ownWeights')}</p>
                      <ul className="divide-y rounded-md border">
                        {weighed.map((piece) => (
                          <li
                            key={piece.id}
                            className="flex items-center justify-between gap-3 px-3 py-1"
                          >
                            <span className="tabular text-sm font-medium">
                              {piece.serialNumber}
                            </span>
                            <span className="flex items-center gap-2">
                              <span className="tabular text-sm">
                                {fmt.weight(Number(piece.measuredWeightG))}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={t('removeOwnWeightAria', {
                                  serial: piece.serialNumber
                                })}
                                onClick={() =>
                                  setRemoving({
                                    productId: piece.id,
                                    serialNumber: piece.serialNumber
                                  })
                                }
                              >
                                <X />
                                {t('removeOwnWeight')}
                              </Button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(item)}
                    >
                      <ClipboardCheck />
                      {item.conferredAt ? t('edit') : t('register')}
                    </Button>
                    {itemPieces.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setWeighing({
                            modelId: item.modelId,
                            modelName: item.modelName,
                            pieces: itemPieces
                          })
                        }
                      >
                        <Scale />
                        {t('weighPiece')}
                      </Button>
                    )}
                    {evaluation.status === 'OUT' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="text-destructive"
                        onClick={() =>
                          setOutOfSpec({
                            modelId: item.modelId,
                            modelName: item.modelName
                          })
                        }
                      >
                        <ShieldAlert />
                        {t('openOutOfSpec')}
                      </Button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}

      <BatchItemSpecDialog
        item={editing}
        supplierName={supplierName}
        busy={upsert.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(data) =>
          upsert.mutateAsync({
            batchId,
            modelId: (editing as BatchItemSpecDto).modelId,
            data
          })
        }
      />
      <PieceWeightDialog
        target={weighing}
        busy={weigh.isPending}
        onClose={() => setWeighing(null)}
        onSubmit={(productId, measuredWeightG) =>
          weigh.mutateAsync({ productId, data: { measuredWeightG } })
        }
      />
      <QualityConfirmDialog
        open={!!removing}
        title={t('removeConfirmTitle', {
          serial: removing?.serialNumber ?? ''
        })}
        description={t('removeConfirmDescription')}
        backLabel={t('removeConfirmBack')}
        confirmLabel={t('removeConfirm')}
        busy={weigh.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const target = removing
          setRemoving(null)
          if (!target) return
          try {
            await weigh.mutateAsync({
              productId: target.productId,
              data: { measuredWeightG: null }
            })
          } catch {
            // O aviso de erro já saiu no toast do hook.
          }
        }}
      />
      <OutOfSpecDialog
        target={outOfSpec}
        busy={openOutOfSpec.isPending}
        onClose={() => setOutOfSpec(null)}
        onSubmit={async (data) => {
          const response = await openOutOfSpec.mutateAsync({
            batchId,
            modelId: (outOfSpec as { modelId: string }).modelId,
            data
          })
          return response.data as OpenOutOfSpecOccurrencesResultDto
        }}
      />
    </DetailSection>
  )
}
