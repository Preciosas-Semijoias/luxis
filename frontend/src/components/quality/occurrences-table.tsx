'use client'

import { tagOf } from '@/lib/serial'
import { type ReactNode, useMemo } from 'react'
import { ShieldAlert, Trash2, Undo2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { OccurrenceStatus, QualityOccurrenceDto } from '@/api/model'
import { formatDaysAtSupplier, isOverdue, pieceTotalCost } from '@/lib/quality'
import { useFormatters } from '@/lib/use-formatters'
import { cn } from '@/lib/utils'
import {
  type DataTableAction,
  type DataTableView,
  DataTable
} from '@/components/data-table/data-table'
import { createDataTableColumnHelper } from '@/components/data-table/features'
import {
  DetailActions,
  DetailBody,
  DetailDivider,
  DetailField,
  DetailFooter,
  DetailHeader,
  DetailPanel,
  DetailSection,
  DetailStamp,
  DetailStats
} from '@/components/data-table/detail-panel'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'
import { Badge } from '@/components/ui/badge'
import {
  STATUS_PILL,
  occurrenceStatusStyles
} from '@/components/quality/quality-styles'

export type OccurrenceRow = QualityOccurrenceDto & {
  /** Custo total da peça (custo + custo do fornecedor); só exibido com permissão. */
  totalCost: number
}

const STATUSES: OccurrenceStatus[] = ['OPEN', 'CLOSED', 'CANCELLED']

const helper = createDataTableColumnHelper<OccurrenceRow>()

/**
 * Lista de ocorrências. `showCosts` é a permissão de ver custo; sem ela nenhum
 * valor em reais é desenhado (a API de revendedora nem chega aqui).
 */
export function OccurrencesTable({
  occurrences,
  showCosts,
  isLoading,
  emptyState,
  onCancel,
  onDiscard
}: {
  occurrences: QualityOccurrenceDto[]
  showCosts: boolean
  isLoading?: boolean
  emptyState?: ReactNode
  onCancel?: (occurrence: QualityOccurrenceDto) => void
  onDiscard?: (occurrence: QualityOccurrenceDto) => void
}) {
  const t = useTranslations('QualityOccurrences')
  const f = useFormatters()

  const rows = useMemo<OccurrenceRow[]>(
    () =>
      occurrences.map((occ) => ({
        ...occ,
        totalCost: pieceTotalCost(occ.unitCost, occ.supplierCost)
      })),
    [occurrences]
  )

  const supplierOptions = useMemo(
    () =>
      [...new Set(rows.map((row) => row.supplierName))]
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({ value: name, label: name })),
    [rows]
  )

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: ShieldAlert,
          records: rows.map((row) => ({
            id: row.id,
            label: `${tagOf(row.serialNumber)} · ${row.modelName}`,
            description: row.supplierName
          }))
        }
      : null
  )

  /** Dias com o fornecedor; só conta como pendência (e pode atrasar) enquanto aberta. */
  const daysCell = (occ: OccurrenceRow) => {
    const isOpen = occ.status === 'OPEN'
    if (occ.status === 'CANCELLED' || (occ.daysAtSupplier == null && !isOpen)) {
      return <span className="text-muted-foreground">—</span>
    }
    const days = formatDaysAtSupplier(occ.daysAtSupplier)
    return (
      <span className="flex items-center gap-1.5 whitespace-nowrap">
        <span className="tabular">{t(days.key, { count: days.count })}</span>
        {isOpen && isOverdue(occ.daysAtSupplier) && (
          <Badge variant="destructive">{t('overdue')}</Badge>
        )}
      </span>
    )
  }

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('serialNumber', {
          header: t('serial'),
          size: 150,
          meta: { label: t('serial') },
          cell: ({ getValue }) => (
            <span className="truncate font-mono text-xs font-medium">
              {getValue()}
            </span>
          )
        }),
        helper.accessor('modelName', {
          header: t('model'),
          size: 200,
          meta: { label: t('model') },
          cell: ({ getValue }) => (
            <span className="truncate font-medium">{getValue()}</span>
          )
        }),
        helper.accessor('supplierName', {
          header: t('supplier'),
          size: 190,
          meta: {
            label: t('supplier'),
            filter: { variant: 'select', options: supplierOptions }
          },
          cell: ({ getValue }) => <span className="truncate">{getValue()}</span>
        }),
        helper.accessor('reason', {
          header: t('reason'),
          size: 160,
          meta: {
            label: t('reason'),
            format: (v) => t(`reasons.${v as QualityOccurrenceDto['reason']}`),
            export: {
              value: (row: OccurrenceRow) => t(`reasons.${row.reason}`)
            },
            filter: {
              variant: 'select',
              options: (
                [
                  'DAMAGE',
                  'TARNISH',
                  'TONE_MISMATCH',
                  'OUT_OF_SPEC',
                  'OTHER'
                ] as const
              ).map((reason) => ({
                value: reason,
                label: t(`reasons.${reason}`)
              }))
            }
          },
          cell: ({ row }) => (
            <span className="min-w-0">
              <span className="block truncate">
                {t(`reasons.${row.original.reason}`)}
              </span>
              {row.original.reasonNote && (
                <span className="text-muted-foreground block truncate text-xs">
                  {t('reasonNote', { note: row.original.reasonNote })}
                </span>
              )}
            </span>
          )
        }),
        helper.accessor('status', {
          header: t('status'),
          size: 130,
          meta: {
            label: t('status'),
            format: (v) => t(`statuses.${v as OccurrenceStatus}`),
            export: {
              value: (row: OccurrenceRow) => t(`statuses.${row.status}`)
            },
            filter: {
              variant: 'select',
              options: STATUSES.map((status) => ({
                value: status,
                label: t(`statuses.${status}`),
                dotClassName: occurrenceStatusStyles[status].dot
              }))
            }
          },
          cell: ({ getValue }) => (
            <span
              className={cn(
                STATUS_PILL,
                occurrenceStatusStyles[getValue()]?.badge
              )}
            >
              {t(`statuses.${getValue()}`)}
            </span>
          )
        }),
        helper.accessor('outcome', {
          header: t('outcome'),
          size: 150,
          sortUndefined: 'last',
          meta: {
            label: t('outcome'),
            format: (v) => (v ? t(`outcomes.${v as 'REBATHED'}`) : '—'),
            export: {
              value: (row: OccurrenceRow) =>
                row.outcome ? t(`outcomes.${row.outcome}`) : ''
            }
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground truncate">
              {getValue() ? t(`outcomes.${getValue() as 'REBATHED'}`) : '—'}
            </span>
          )
        }),
        helper.accessor('daysAtSupplier', {
          header: t('daysColumn'),
          size: 190,
          sortUndefined: 'last',
          meta: {
            label: t('daysColumn'),
            export: { format: 'integer' },
            filter: { variant: 'range' }
          },
          cell: ({ row }) => daysCell(row.original)
        }),
        ...(showCosts
          ? [
              helper.accessor('totalCost', {
                header: t('cost'),
                size: 130,
                meta: {
                  label: t('cost'),
                  align: 'end' as const,
                  export: { format: 'currency' as const },
                  filter: {
                    variant: 'range' as const,
                    format: f.currencyCompact
                  },
                  footerSum: true,
                  format: f.currency
                },
                cell: ({ getValue }: { getValue: () => number }) => (
                  <span className="font-medium tabular">
                    {f.currency(getValue())}
                  </span>
                )
              })
            ]
          : []),
        helper.accessor('openedAt', {
          header: t('opened'),
          size: 130,
          sortFn: 'datetime',
          meta: {
            label: t('opened'),
            export: { format: 'date' },
            filter: { variant: 'date' },
            format: (v) => f.date(v as string)
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">{f.date(getValue())}</span>
          )
        })
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, f, showCosts, supplierOptions]
  )

  const views = useMemo<DataTableView<OccurrenceRow>[]>(
    () => [
      ...STATUSES.map((status) => ({
        id: status.toLowerCase(),
        label: t(`views.${status}`),
        filter: (row: OccurrenceRow) => row.status === status
      })),
      { id: 'all', label: t('filterAll') }
    ],
    [t]
  )

  /** Só peça aberta que ainda não foi enviada pode voltar ao estoque ou virar perda. */
  const rowActions = (row: OccurrenceRow): DataTableAction[] => {
    if (row.status !== 'OPEN' || row.daysAtSupplier != null) return []
    return [
      ...(onCancel
        ? [
            {
              id: 'cancel',
              label: t('cancelAction'),
              icon: Undo2,
              onSelect: () => onCancel(row)
            }
          ]
        : []),
      ...(onDiscard
        ? [
            {
              id: 'discard',
              label: t('discardAction'),
              icon: Trash2,
              destructive: true,
              separator: true,
              onSelect: () => onDiscard(row)
            }
          ]
        : [])
    ]
  }

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey="admin-quality-occurrences"
      exportFileName={t('exportFileName')}
      isLoading={isLoading}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'openedAt', desc: true }]}
      initialColumnVisibility={{ outcome: false }}
      views={views}
      rowActions={rowActions}
      detailLabel={(row) => `${t('overline')} ${tagOf(row.serialNumber)}`}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.modelName}</div>
            <div className="text-muted-foreground truncate text-xs">
              <span className="font-mono">{tagOf(row.serialNumber)}</span> ·{' '}
              {row.supplierName}
            </div>
            <div className="text-muted-foreground mt-0.5 text-xs">
              {t(`reasons.${row.reason}`)}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            {showCosts && (
              <div className="text-sm font-semibold tabular">
                {f.currency(row.totalCost)}
              </div>
            )}
            <span
              className={cn(
                STATUS_PILL,
                occurrenceStatusStyles[row.status]?.badge
              )}
            >
              {t(`statuses.${row.status}`)}
            </span>
            {row.status === 'OPEN' && isOverdue(row.daysAtSupplier) && (
              <Badge variant="destructive">{t('overdue')}</Badge>
            )}
          </div>
        </div>
      )}
      renderDetail={(row, ctx) => {
        const days = formatDaysAtSupplier(row.daysAtSupplier)
        return (
          <DetailPanel>
            <DetailHeader
              overline={t('overline')}
              title={tagOf(row.serialNumber)}
              subtitle={`${row.modelName} · ${row.supplierName}`}
              onClose={ctx.close}
              onNext={ctx.next}
              onPrevious={ctx.previous}
            />
            <DetailStats
              items={[
                { label: t('status'), value: t(`statuses.${row.status}`) },
                {
                  label: t('daysColumn'),
                  value:
                    row.status === 'CANCELLED' ||
                    (row.daysAtSupplier == null && row.status !== 'OPEN')
                      ? '—'
                      : t(days.key, { count: days.count })
                },
                { label: t('opened'), value: f.dateShort(row.openedAt) },
                ...(showCosts
                  ? [
                      {
                        label: t('cost'),
                        value: f.currencyCompact(row.totalCost)
                      }
                    ]
                  : [])
              ]}
            />
            <DetailDivider />
            <DetailBody>
              <DetailSection title={t('detailsSection')}>
                <DetailField label={t('supplier')} value={row.supplierName} />
                <DetailField
                  label={t('reason')}
                  value={
                    <>
                      {t(`reasons.${row.reason}`)}
                      {row.reasonNote && (
                        <span className="text-muted-foreground block text-xs font-normal">
                          {t('reasonNote', { note: row.reasonNote })}
                        </span>
                      )}
                    </>
                  }
                />
                <DetailField
                  label={t('origin')}
                  value={t(`origins.${row.origin}`)}
                />
                {row.outcome && (
                  <DetailField
                    label={t('outcome')}
                    value={t(`outcomes.${row.outcome}`)}
                  />
                )}
                {row.closedAt && (
                  <DetailField
                    label={t('closedAt')}
                    value={f.date(row.closedAt)}
                  />
                )}
              </DetailSection>
            </DetailBody>
            <DetailDivider />
            <DetailFooter>
              <div className="flex flex-wrap items-center gap-2">
                <DetailStamp
                  tone={
                    row.status === 'OPEN'
                      ? 'warning'
                      : row.status === 'CLOSED'
                        ? 'success'
                        : 'neutral'
                  }
                  label={t(`statuses.${row.status}`)}
                />
                {row.status === 'OPEN' && isOverdue(row.daysAtSupplier) && (
                  <Badge variant="destructive">{t('overdue')}</Badge>
                )}
              </div>
              <DetailActions actions={rowActions(row)} />
            </DetailFooter>
          </DetailPanel>
        )
      }}
    />
  )
}
