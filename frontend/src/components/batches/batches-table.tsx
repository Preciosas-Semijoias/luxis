'use client'

import { useMemo } from 'react'
import { useServerPage } from '@/hooks/use-server-page'
import { useBatchesPage } from '@/hooks/use-batches'
import { toBatchesPageParams } from '@/lib/page-params'
import { Boxes, PackageOpen, Store, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { GetOneBatchResponse } from '@/hooks/use-batches'
import { useFormatters } from '@/lib/use-formatters'
import { useRouter } from '@/lib/i18n/navigation'
import { cn } from '@/lib/utils'
import {
  type DataTableAction,
  DataTable
} from '@/components/data-table/data-table'
import { createDataTableColumnHelper } from '@/components/data-table/features'
import {
  DetailActions,
  DetailBody,
  DetailDivider,
  DetailFooter,
  DetailHeader,
  DetailList,
  DetailListItem,
  DetailPanel,
  DetailRow,
  DetailSection,
  DetailStats,
  DetailTotal
} from '@/components/data-table/detail-panel'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'
import { BatchItemSpecs } from '@/components/specs/batch-item-specs'

type BatchItem = GetOneBatchResponse['items'][number]

export type BatchRow = GetOneBatchResponse & {
  modelCount: number
  cost: number
  saleValue: number
  averageCost: number
  sortedItems: BatchItem[]
}

type BatchesTableProps = {
  isLoading?: boolean
  emptyState?: React.ReactNode
  onDelete?: (batch: GetOneBatchResponse) => void
  /** Registrar problema numa peça em estoque do lote (quem tem permissão). */
  onReportProblem?: (target: {
    id: string
    serial: string
    modelName: string
  }) => void
}

const PRODUCT_STATUS_BADGE: Record<string, string> = {
  IN_STOCK: 'bg-badge-5 text-badge-text-5',
  ASSIGNED: 'bg-badge-3 text-badge-text-3',
  SOLD: 'bg-badge-4 text-badge-text-4',
  QUARANTINE: 'bg-badge-3 text-badge-text-3',
  AT_SUPPLIER: 'bg-badge-2 text-badge-text-2',
  LOST: 'bg-badge-6 text-badge-text-6'
}

const helper = createDataTableColumnHelper<BatchRow>()

const INITIAL_PARAMS = { page: 1, limit: 50, sort: 'arrivalDate:desc' }

export function BatchesTable({
  isLoading,
  emptyState,
  onDelete,
  onReportProblem
}: BatchesTableProps) {
  const t = useTranslations('BatchesTable')
  const tStatus = useTranslations('ProductsTable.statuses')
  const tProducts = useTranslations('ProductsTable')
  const f = useFormatters()
  const router = useRouter()

  const {
    items: batches,
    server,
    isLoading: isLoadingPage
  } = useServerPage({
    translate: toBatchesPageParams,
    initial: INITIAL_PARAMS,
    usePage: useBatchesPage
  })

  const rows = useMemo<BatchRow[]>(
    () =>
      batches.map((batch) => {
        const cost = Number(batch.totalCost.value) || 0
        return {
          ...batch,
          modelCount: new Set(batch.items.map((item) => item.modelId)).size,
          cost,
          saleValue: batch.items.reduce(
            (acc, item) =>
              acc + (Number(item.salePrice.value) || 0) * (item.quantity || 1),
            0
          ),
          averageCost: batch.totalItems ? cost / batch.totalItems : 0,
          sortedItems: [...batch.items].sort((a, b) =>
            (a.modelName?.value ?? '').localeCompare(b.modelName?.value ?? '')
          )
        }
      }),
    [batches]
  )

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: PackageOpen,
          records: rows.map((row) => ({
            id: row.id,
            label: `${row.supplierName} · ${f.date(row.arrivalDate)}`,
            description: t('itemCount', { count: row.totalItems })
          }))
        }
      : null
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('arrivalDate', {
          header: t('arrivalDate'),
          size: 150,
          sortFn: 'datetime',
          meta: {
            label: t('arrivalDate'),
            export: { format: 'date' },
            filter: { variant: 'date' },
            format: (v) => f.date(v as string)
          },
          cell: ({ getValue }) => (
            <span className="font-medium tabular">{f.date(getValue())}</span>
          )
        }),
        helper.accessor('supplierName', {
          header: t('supplier'),
          size: 240,
          meta: { label: t('supplier') },
          cell: ({ getValue }) => {
            const name = getValue() ?? '—'
            return (
              <span className="flex items-center gap-2.5">
                <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                  {name.slice(0, 1).toUpperCase()}
                </span>
                <span className="truncate">{name}</span>
              </span>
            )
          }
        }),
        helper.accessor('modelCount', {
          header: t('models'),
          size: 110,
          enableSorting: false,
          meta: {
            label: t('models'),
            align: 'end',
            export: { format: 'integer' },
            format: (v) => f.number(v)
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">
              {f.number(getValue())}
            </span>
          )
        }),
        helper.accessor('totalItems', {
          header: t('items'),
          size: 110,
          meta: {
            label: t('items'),
            align: 'end',
            export: { format: 'integer' },
            format: (v) => f.number(v)
          }
        }),
        helper.accessor('averageCost', {
          header: t('averageCost'),
          size: 140,
          enableSorting: false,
          meta: {
            label: t('averageCost'),
            align: 'end',
            export: { format: 'currency' },
            format: f.currency
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">
              {f.currency(getValue())}
            </span>
          )
        }),
        helper.accessor('saleValue', {
          header: t('saleValue'),
          size: 150,
          enableSorting: false,
          meta: {
            label: t('saleValue'),
            align: 'end',
            export: { format: 'currency' },
            format: f.currency
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">
              {f.currency(getValue())}
            </span>
          )
        }),
        helper.accessor('cost', {
          header: t('totalCost'),
          size: 160,
          meta: {
            label: t('totalCost'),
            align: 'end',
            export: { format: 'currency' },
            format: f.currency
          },
          cell: ({ getValue }) => (
            <span className="font-medium">{f.currency(getValue())}</span>
          )
        })
      ]),
    [t, f]
  )

  const rowActions = (row: BatchRow): DataTableAction[] => [
    {
      id: 'products',
      label: t('viewProducts'),
      icon: Boxes,
      onSelect: () => router.push('/home/products')
    },
    {
      id: 'supplier',
      label: t('viewSupplier'),
      icon: Store,
      onSelect: () => router.push('/home/suppliers')
    },
    ...(onDelete
      ? [
          {
            id: 'delete',
            label: t('delete'),
            icon: Trash2,
            destructive: true,
            separator: true,
            onSelect: () => onDelete(row)
          }
        ]
      : [])
  ]

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey="admin-batches"
      exportFileName={t('exportFileName')}
      isLoading={isLoading || isLoadingPage}
      server={server}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'arrivalDate', desc: true }]}
      initialColumnVisibility={{ saleValue: false, averageCost: false }}
      rowActions={rowActions}
      detailLabel={(row) => `${row.supplierName} · ${f.date(row.arrivalDate)}`}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
            {(row.supplierName ?? '—').slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.supplierName}</div>
            <div className="text-muted-foreground text-xs tabular">
              {f.date(row.arrivalDate)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-semibold tabular">
              {f.currency(row.cost)}
            </div>
            <div className="text-muted-foreground text-xs">
              {t('itemCount', { count: row.totalItems })}
            </div>
          </div>
        </div>
      )}
      renderDetail={(row, ctx) => (
        <DetailPanel>
          <DetailHeader
            overline={t('overline')}
            title={row.supplierName}
            subtitle={t('arrivedOn', { date: f.date(row.arrivalDate) })}
            onClose={ctx.close}
            onNext={ctx.next}
            onPrevious={ctx.previous}
          />
          <DetailStats
            items={[
              { label: t('arrival'), value: f.dateShort(row.arrivalDate) },
              { label: t('items'), value: f.number(row.totalItems) },
              { label: t('models'), value: f.number(row.modelCount) },
              { label: t('since'), value: f.relative(row.arrivalDate) }
            ]}
          />
          <DetailDivider />
          <DetailBody>
            <DetailSection
              title={t('receivedItems')}
              aside={
                <>
                  <span>{t('qty')}</span>
                  <span>{t('unitCost')}</span>
                </>
              }
            >
              {row.sortedItems.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">
                  {t('noItems')}
                </p>
              ) : (
                <DetailList>
                  {row.sortedItems.map((item) => {
                    const reportable =
                      !!onReportProblem && item.status === 'IN_STOCK'
                    return (
                      <DetailListItem
                        key={item.id}
                        title={item.modelName?.value || t('noModel')}
                        subtitle={
                          <>
                            <span className="tabular">
                              {item.serialNumber.value}
                            </span>
                            <span
                              className={cn(
                                'rounded-full px-1.5 py-px text-[10px] font-medium',
                                PRODUCT_STATUS_BADGE[item.status]
                              )}
                            >
                              {tStatus(item.status)}
                            </span>
                            {reportable && (
                              <span className="text-primary">
                                · {tProducts('reportProblem')}
                              </span>
                            )}
                          </>
                        }
                        onClick={
                          reportable
                            ? () =>
                                onReportProblem({
                                  id: item.id,
                                  serial: item.serialNumber.value,
                                  modelName: item.modelName?.value ?? ''
                                })
                            : undefined
                        }
                        quantity={item.quantity || 1}
                        value={f.currency(item.unitCost.value)}
                      />
                    )
                  })}
                </DetailList>
              )}
            </DetailSection>
            <BatchItemSpecs
              batchId={row.id}
              supplierName={row.supplierName}
              pieces={row.items.map((item) => ({
                id: item.id,
                serialNumber: item.serialNumber.value,
                modelId: item.modelId,
                exchangeBorn: item.exchangeBorn,
                measuredWeightG: item.measuredWeightG
              }))}
            />
          </DetailBody>
          <DetailDivider />
          <DetailFooter>
            <DetailRow
              label={t('averageCost')}
              value={f.currency(row.averageCost)}
            />
            <DetailRow
              label={t('saleValue')}
              value={f.currency(row.saleValue)}
              tone="accent"
            />
            <DetailTotal
              label={t('totalCost')}
              currency="R$"
              value={f.amount(row.cost)}
            />
            <DetailActions actions={rowActions(row)} />
          </DetailFooter>
        </DetailPanel>
      )}
    />
  )
}
