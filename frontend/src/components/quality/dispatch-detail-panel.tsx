'use client'

import { tagOf } from '@/lib/serial'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ListPlus, PackageCheck, Send, XCircle } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { QualityOccurrenceDto, SupplierDispatchDto } from '@/api/model'
import type {
  DataTableAction,
  DetailContext
} from '@/components/data-table/data-table'
import {
  DetailActions,
  DetailBody,
  DetailDivider,
  DetailFooter,
  DetailHeader,
  DetailList,
  DetailPanel,
  DetailSection,
  DetailStamp,
  DetailStats
} from '@/components/data-table/detail-panel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { OccurrencePicker } from '@/components/quality/occurrence-picker'
import { QualityConfirmDialog } from '@/components/quality/confirm-dialog'
import { ResolveItemDialog } from '@/components/quality/resolve-item-dialog'
import { dispatchStatusStyles } from '@/components/quality/quality-styles'
import {
  useAddOccurrences,
  useBusyOccurrenceIds,
  useCancelDispatch,
  useCloseDispatch,
  useQualityOccurrences,
  useRemoveOccurrence,
  useResolveItem,
  useSendDispatch,
  useSupplierDispatch
} from '@/hooks/use-quality'
import { useFormatters } from '@/lib/use-formatters'
import { formatDaysAtSupplier, isOverdue, pieceTotalCost } from '@/lib/quality'

type Confirm = 'send' | 'close' | 'cancel' | null

/**
 * Painel de detalhe da remessa: monta, envia, confere peça a peça, encerra ou
 * cancela. Vive dentro do DataTable da aba Remessas (no lugar do antigo diálogo).
 */
export function DispatchDetailPanel({
  dispatch: row,
  showCosts,
  context
}: {
  dispatch: SupplierDispatchDto
  showCosts: boolean
  context: DetailContext
}) {
  const t = useTranslations('QualityDispatch')
  const tOcc = useTranslations('QualityOccurrences')
  const f = useFormatters()
  const queryClient = useQueryClient()
  const { data: detail, isLoading } = useSupplierDispatch(row.id)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [resolving, setResolving] = useState<QualityOccurrenceDto | null>(null)
  const [adding, setAdding] = useState(false)
  const [toAdd, setToAdd] = useState<string[]>([])

  const send = useSendDispatch(queryClient)
  const closeDispatch = useCloseDispatch(queryClient)
  const cancel = useCancelDispatch(queryClient)
  const remove = useRemoveOccurrence(queryClient)
  const add = useAddOccurrences(queryClient)
  const resolve = useResolveItem(queryClient)

  // O detalhe traz os itens; enquanto carrega, vale o resumo da linha.
  const dispatch = detail ?? row
  const isOpenDispatch = dispatch.status === 'OPEN'
  const isSent = dispatch.status === 'SENT'
  const supplierId = dispatch.supplierId
  const { data: openOccurrences } = useQualityOccurrences(
    { status: 'OPEN', supplierId },
    adding && !!supplierId
  )
  const busyIds = useBusyOccurrenceIds(supplierId, adding)
  const addable = (openOccurrences ?? []).filter(
    (occ) => !busyIds.ids.has(occ.id)
  )

  const runConfirmed = () => {
    if (!confirm) return
    const id = dispatch.id
    if (confirm === 'send') send.mutate({ id })
    if (confirm === 'close') closeDispatch.mutate({ id })
    if (confirm === 'cancel') {
      cancel.mutate({ id }, { onSuccess: () => context.close() })
    }
    setConfirm(null)
  }

  const confirmTexts = {
    send: [t('sendConfirmTitle'), t('sendConfirmDescription')],
    close: [t('closeConfirmTitle'), t('closeHint')],
    cancel: [t('cancelConfirmTitle'), t('cancelConfirmDescription')]
  } as const

  const actions: DataTableAction[] = [
    ...(isOpenDispatch
      ? [
          {
            id: 'send',
            label: t('send'),
            icon: Send,
            primary: true,
            disabled: dispatch.itemCount === 0,
            onSelect: () => setConfirm('send')
          },
          {
            id: 'add',
            label: t('addPieces'),
            icon: ListPlus,
            onSelect: () => setAdding((value) => !value)
          },
          {
            id: 'cancel',
            label: t('cancelDispatch'),
            icon: XCircle,
            destructive: true,
            onSelect: () => setConfirm('cancel')
          }
        ]
      : []),
    ...(isSent
      ? [
          {
            id: 'close',
            label: t('close'),
            icon: PackageCheck,
            primary: true,
            onSelect: () => setConfirm('close')
          }
        ]
      : [])
  ]

  return (
    <DetailPanel>
      <DetailHeader
        overline={t('overline')}
        title={dispatch.supplierName}
        subtitle={f.dateTime(dispatch.createdAt)}
        onClose={context.close}
        onNext={context.next}
        onPrevious={context.previous}
      />
      <DetailStats
        className="max-sm:grid-cols-2"
        items={[
          {
            label: t('columns.status'),
            value: t(`statuses.${dispatch.status}`)
          },
          { label: t('columns.items'), value: f.number(dispatch.itemCount) },
          {
            label: t('columns.returned'),
            value: f.number(dispatch.returnedCount)
          },
          {
            label: t('columns.pending'),
            value: f.number(dispatch.pendingCount)
          }
        ]}
      />
      <DetailDivider />
      <DetailBody>
        <DetailSection
          title={t('piecesSection')}
          aside={<span>{t('piecesAside')}</span>}
        >
          {isLoading || !detail ? (
            <Skeleton className="h-24 w-full" />
          ) : detail.items.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">
              {t('emptyItems')}
            </p>
          ) : (
            <DetailList>
              {detail.items.map((item) => {
                const occ = item.occurrence
                const days = formatDaysAtSupplier(occ.daysAtSupplier)
                const done = occ.status !== 'OPEN'
                return (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">
                        <span className="font-mono text-xs">
                          {tagOf(occ.serialNumber)}
                        </span>
                        <span className="text-muted-foreground block truncate text-xs font-normal">
                          {occ.modelName}
                        </span>
                      </div>
                      <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
                        <span>{tOcc(`reasons.${occ.reason}`)}</span>
                        {item.sentAt && (
                          <span>
                            · {t('sentAt', { date: f.date(item.sentAt) })}
                          </span>
                        )}
                        {item.returnedAt && (
                          <span>
                            ·{' '}
                            {t('returnedAt', { date: f.date(item.returnedAt) })}
                          </span>
                        )}
                        {occ.daysAtSupplier != null && !done && (
                          <span>· {tOcc(days.key, { count: days.count })}</span>
                        )}
                        {!done && isOverdue(occ.daysAtSupplier) && (
                          <Badge variant="destructive">{tOcc('overdue')}</Badge>
                        )}
                      </div>
                    </div>
                    {done ? (
                      <div className="text-right text-xs">
                        <div className="font-medium">
                          {occ.outcome ? tOcc(`outcomes.${occ.outcome}`) : ''}
                        </div>
                        {showCosts && (
                          <div className="text-muted-foreground tabular">
                            {f.currency(
                              pieceTotalCost(occ.unitCost, occ.supplierCost)
                            )}
                          </div>
                        )}
                      </div>
                    ) : isSent && !item.returnedAt ? (
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{t('pendingBadge')}</Badge>
                        <Button size="sm" onClick={() => setResolving(occ)}>
                          {t('resolve')}
                        </Button>
                      </div>
                    ) : isOpenDispatch ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          remove.mutate({
                            id: dispatch.id,
                            occurrenceId: occ.id
                          })
                        }
                      >
                        {t('remove')}
                      </Button>
                    ) : null}
                  </li>
                )
              })}
            </DetailList>
          )}
        </DetailSection>

        {adding && isOpenDispatch && (
          <DetailSection title={t('addPieces')} className="space-y-2">
            <OccurrencePicker
              occurrences={addable}
              selected={toAdd}
              onChange={setToAdd}
            />
            <Button
              size="sm"
              disabled={toAdd.length === 0 || add.isPending}
              onClick={() => {
                add.mutate(
                  { id: dispatch.id, data: { occurrenceIds: toAdd } },
                  {
                    onSuccess: () => {
                      setToAdd([])
                      setAdding(false)
                    }
                  }
                )
              }}
            >
              {t('addSubmit')}
            </Button>
          </DetailSection>
        )}
      </DetailBody>
      <DetailDivider />
      <DetailFooter>
        <DetailStamp
          tone={dispatchStatusStyles[dispatch.status]?.tone}
          label={t(`statuses.${dispatch.status}`)}
          description={t(`stampDescriptions.${dispatch.status}`)}
        />
        <DetailActions actions={actions} />
      </DetailFooter>

      <ResolveItemDialog
        isOpen={!!resolving}
        occurrence={resolving}
        busy={resolve.isPending}
        onClose={() => setResolving(null)}
        onSubmit={(occurrenceId, dto) => {
          const item = detail?.items.find(
            (entry) => entry.occurrence.id === occurrenceId
          )
          if (item) return resolve.mutateAsync({ id: item.id, data: dto })
        }}
      />

      <QualityConfirmDialog
        open={confirm !== null}
        title={confirm ? confirmTexts[confirm][0] : ''}
        description={confirm ? confirmTexts[confirm][1] : ''}
        backLabel={t('back')}
        confirmLabel={t('confirm')}
        destructive={confirm === 'cancel'}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      />
    </DetailPanel>
  )
}
