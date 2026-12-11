'use client'

import { type ReactNode, useMemo } from 'react'
import { Truck } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { DispatchStatus, SupplierDispatchDto } from '@/api/model'
import { useFormatters } from '@/lib/use-formatters'
import { cn } from '@/lib/utils'
import {
  type DataTableView,
  DataTable
} from '@/components/data-table/data-table'
import { createDataTableColumnHelper } from '@/components/data-table/features'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'
import { DispatchDetailPanel } from '@/components/quality/dispatch-detail-panel'
import {
  STATUS_PILL,
  dispatchStatusStyles
} from '@/components/quality/quality-styles'

const STATUSES: DispatchStatus[] = ['OPEN', 'SENT', 'CLOSED', 'CANCELLED']

const helper = createDataTableColumnHelper<SupplierDispatchDto>()

function DispatchStatusBadge({ status }: { status: DispatchStatus }) {
  const t = useTranslations('QualityDispatch')
  return (
    <span className={cn(STATUS_PILL, dispatchStatusStyles[status]?.badge)}>
      {t(`statuses.${status}`)}
    </span>
  )
}

/**
 * Remessas aos fornecedores. O detalhe (conferir peça a peça, enviar, encerrar,
 * incluir/tirar peças e cancelar) abre no painel lateral da tabela.
 */
export function DispatchesTable({
  dispatches,
  showCosts,
  isLoading,
  emptyState
}: {
  dispatches: SupplierDispatchDto[]
  showCosts: boolean
  isLoading?: boolean
  emptyState?: ReactNode
}) {
  const t = useTranslations('QualityDispatch')
  const f = useFormatters()

  const supplierOptions = useMemo(
    () =>
      [...new Set(dispatches.map((row) => row.supplierName))]
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({ value: name, label: name })),
    [dispatches]
  )

  useRegisterCommandRecords(
    dispatches.length
      ? {
          label: t('records'),
          icon: Truck,
          records: dispatches.map((row) => ({
            id: row.id,
            label: `${t('overline')} · ${row.supplierName}`,
            description: `${f.date(row.createdAt)} · ${t(`statuses.${row.status}`)}`
          }))
        }
      : null
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('supplierName', {
          header: t('columns.supplier'),
          size: 240,
          meta: {
            label: t('columns.supplier'),
            filter: { variant: 'select', options: supplierOptions }
          },
          cell: ({ getValue }) => (
            <span className="flex items-center gap-2.5">
              <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                {getValue().slice(0, 1).toUpperCase()}
              </span>
              <span className="truncate font-medium">{getValue()}</span>
            </span>
          )
        }),
        helper.accessor('status', {
          header: t('columns.status'),
          size: 140,
          meta: {
            label: t('columns.status'),
            format: (v) => t(`statuses.${v as DispatchStatus}`),
            export: {
              value: (row: SupplierDispatchDto) => t(`statuses.${row.status}`)
            },
            filter: {
              variant: 'select',
              options: STATUSES.map((status) => ({
                value: status,
                label: t(`statuses.${status}`),
                dotClassName: dispatchStatusStyles[status].dot
              }))
            }
          },
          cell: ({ getValue }) => <DispatchStatusBadge status={getValue()} />
        }),
        helper.accessor('itemCount', {
          header: t('columns.items'),
          size: 100,
          meta: {
            label: t('columns.items'),
            align: 'end',
            export: { format: 'integer' },
            footerSum: true,
            format: (v) => f.number(v)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{f.number(getValue())}</span>
          )
        }),
        helper.accessor('returnedCount', {
          header: t('columns.returned'),
          size: 120,
          meta: {
            label: t('columns.returned'),
            align: 'end',
            export: { format: 'integer' },
            footerSum: true,
            format: (v) => f.number(v)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{f.number(getValue())}</span>
          )
        }),
        helper.accessor('pendingCount', {
          header: t('columns.pending'),
          size: 120,
          meta: {
            label: t('columns.pending'),
            align: 'end',
            export: { format: 'integer' },
            footerSum: true,
            format: (v) => f.number(v)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{f.number(getValue())}</span>
          )
        }),
        helper.accessor('createdAt', {
          header: t('columns.created'),
          size: 130,
          sortFn: 'datetime',
          meta: {
            label: t('columns.created'),
            export: { format: 'date' },
            filter: { variant: 'date' },
            format: (v) => f.date(v as string)
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">{f.date(getValue())}</span>
          )
        }),
        helper.accessor('sentAt', {
          header: t('columns.sent'),
          size: 130,
          sortFn: 'datetime',
          sortUndefined: 'last',
          meta: {
            label: t('columns.sent'),
            export: { format: 'date' },
            filter: { variant: 'date' },
            format: (v) => f.date(v as string)
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">{f.date(getValue())}</span>
          )
        })
      ]),
    [t, f, supplierOptions]
  )

  const views = useMemo<DataTableView<SupplierDispatchDto>[]>(
    () => [
      { id: 'all', label: t('viewAll') },
      ...STATUSES.map((status) => ({
        id: status.toLowerCase(),
        label: t(`statuses.${status}`),
        filter: (row: SupplierDispatchDto) => row.status === status
      }))
    ],
    [t]
  )

  return (
    <DataTable
      data={dispatches}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey="admin-quality-dispatches"
      exportFileName={t('exportFileName')}
      isLoading={isLoading}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'createdAt', desc: true }]}
      views={views}
      detailLabel={(row) => `${t('overline')} · ${row.supplierName}`}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
            {row.supplierName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.supplierName}</div>
            <div className="text-muted-foreground text-xs tabular">
              {f.date(row.createdAt)} · {t('columns.items')}: {row.itemCount}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <DispatchStatusBadge status={row.status} />
            <div className="text-muted-foreground text-xs tabular">
              {row.returnedCount}/{row.itemCount}
            </div>
          </div>
        </div>
      )}
      renderDetail={(row, ctx) => (
        <DispatchDetailPanel
          dispatch={row}
          showCosts={showCosts}
          context={ctx}
        />
      )}
    />
  )
}
