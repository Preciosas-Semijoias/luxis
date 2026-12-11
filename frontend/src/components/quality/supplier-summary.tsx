'use client'

import { type ReactNode, useMemo } from 'react'
import { ShieldAlert } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { SupplierQualityDto } from '@/api/model'
import { formatDeviation } from '@/lib/specs'
import { useFormatters } from '@/lib/use-formatters'
import { DataTable } from '@/components/data-table/data-table'
import { createDataTableColumnHelper } from '@/components/data-table/features'
import {
  DetailBody,
  DetailDivider,
  DetailField,
  DetailFooter,
  DetailHeader,
  DetailPanel,
  DetailSection,
  DetailStats,
  DetailTotal
} from '@/components/data-table/detail-panel'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'
import { Badge } from '@/components/ui/badge'

const helper = createDataTableColumnHelper<SupplierQualityDto>()

/** Visão por fornecedor: pendências, desfechos, demora média e custo. */
export function SupplierSummary({
  suppliers,
  showCosts,
  isLoading,
  emptyState
}: {
  suppliers: SupplierQualityDto[]
  showCosts: boolean
  isLoading?: boolean
  emptyState?: ReactNode
}) {
  const t = useTranslations('QualitySuppliers')
  const f = useFormatters()

  const deviationLabel = (value: number | null) =>
    value == null ? t('noDeviation') : formatDeviation(value, f.locale)
  // Em módulo: sem sinal, para +5% e -5% não se anularem.
  const absDeviationLabel = (value: number | null) =>
    value == null
      ? t('noDeviation')
      : `${new Intl.NumberFormat(f.locale, { maximumFractionDigits: 1 }).format(Math.round(Math.abs(value) * 10) / 10)}%`

  const averageLabel = (value: number | null) =>
    value == null
      ? t('noAverage')
      : t('days', { count: Math.round(value * 10) / 10 })

  useRegisterCommandRecords(
    suppliers.length
      ? {
          label: t('records'),
          icon: ShieldAlert,
          records: suppliers.map((row) => ({
            id: row.supplierId,
            label: row.supplierName,
            description: `${t('open')}: ${row.openCount}`
          }))
        }
      : null
  )

  const count = (id: keyof SupplierQualityDto, header: string, size = 120) =>
    helper.accessor(id as 'occurrences', {
      header,
      size,
      meta: {
        label: header,
        align: 'end',
        export: { format: 'integer' },
        footerSum: true,
        format: (v) => f.number(v)
      },
      cell: ({ getValue }) => (
        <span className="tabular">{f.number(getValue())}</span>
      )
    })

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('supplierName', {
          header: t('supplier'),
          size: 240,
          meta: { label: t('supplier') },
          cell: ({ getValue }) => (
            <span className="flex items-center gap-2.5">
              <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                {getValue().slice(0, 1).toUpperCase()}
              </span>
              <span className="truncate font-medium">{getValue()}</span>
            </span>
          )
        }),
        count('occurrences', t('occurrences'), 130),
        count('openCount', t('open')),
        helper.accessor('overdueCount', {
          header: t('overdue'),
          size: 120,
          meta: {
            label: t('overdue'),
            align: 'end',
            export: { format: 'integer' },
            footerSum: true,
            format: (v) => f.number(v)
          },
          cell: ({ getValue }) =>
            getValue() > 0 ? (
              <Badge variant="destructive">{getValue()}</Badge>
            ) : (
              <span className="tabular">0</span>
            )
        }),
        count('rebathedCount', t('rebathed')),
        count('exchangedCount', t('exchanged')),
        count('refundedCount', t('refunded')),
        count('lostCount', t('lost')),
        helper.accessor('averageDaysToResolve', {
          header: t('avgDays'),
          size: 150,
          sortUndefined: 'last',
          meta: {
            label: t('avgDays'),
            align: 'end',
            format: (v) => averageLabel(v as number | null)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{averageLabel(getValue())}</span>
          )
        }),
        count('itemsConferred', t('itemsConferred'), 140),
        count('itemsOutOfSpec', t('itemsOutOfSpec'), 170),
        helper.accessor('avgWeightDeviationPct', {
          header: t('avgWeightDeviation'),
          size: 170,
          sortUndefined: 'last',
          meta: {
            label: t('avgWeightDeviation'),
            align: 'end',
            format: (v) => deviationLabel(v as number | null)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{deviationLabel(getValue())}</span>
          )
        }),
        helper.accessor('avgAbsWeightDeviationPct', {
          header: t('avgAbsWeightDeviation'),
          size: 190,
          sortUndefined: 'last',
          meta: {
            label: t('avgAbsWeightDeviation'),
            align: 'end',
            format: (v) => absDeviationLabel(v as number | null)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{absDeviationLabel(getValue())}</span>
          )
        }),
        ...(showCosts
          ? [
              helper.accessor('totalCost', {
                header: t('totalCost'),
                size: 150,
                meta: {
                  label: t('totalCost'),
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
          : [])
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, f, showCosts]
  )

  return (
    <DataTable
      data={suppliers}
      columns={columns}
      getRowId={(row) => row.supplierId}
      storageKey="admin-quality-suppliers"
      exportFileName={t('exportFileName')}
      isLoading={isLoading}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'openCount', desc: true }]}
      initialColumnVisibility={{
        rebathedCount: false,
        exchangedCount: false,
        refundedCount: false
      }}
      detailLabel={(row) => `${t('overline')} · ${row.supplierName}`}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
            {row.supplierName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.supplierName}</div>
            <div className="text-muted-foreground text-xs tabular">
              {t('open')}: {row.openCount} · {t('overdue')}: {row.overdueCount}
            </div>
          </div>
          {showCosts && (
            <div className="text-sm font-semibold tabular">
              {f.currency(row.totalCost)}
            </div>
          )}
        </div>
      )}
      renderDetail={(row, ctx) => (
        <DetailPanel>
          <DetailHeader
            overline={t('overline')}
            title={row.supplierName}
            subtitle={`${t('avgDays')}: ${averageLabel(row.averageDaysToResolve)}`}
            onClose={ctx.close}
            onNext={ctx.next}
            onPrevious={ctx.previous}
          />
          <DetailStats
            className="max-sm:grid-cols-2"
            items={[
              { label: t('occurrences'), value: f.number(row.occurrences) },
              { label: t('open'), value: f.number(row.openCount) },
              { label: t('overdue'), value: f.number(row.overdueCount) },
              { label: t('lost'), value: f.number(row.lostCount) }
            ]}
          />
          <DetailDivider />
          <DetailBody>
            <DetailSection title={t('conferenceSection')}>
              <DetailField
                label={t('itemsConferred')}
                value={f.number(row.itemsConferred)}
              />
              <DetailField
                label={t('itemsOutOfSpec')}
                value={f.number(row.itemsOutOfSpec)}
              />
              <DetailField
                label={t('avgWeightDeviation')}
                value={deviationLabel(row.avgWeightDeviationPct)}
              />
              <DetailField
                label={t('avgAbsWeightDeviation')}
                value={absDeviationLabel(row.avgAbsWeightDeviationPct)}
              />
            </DetailSection>
            <DetailSection title={t('outcomesSection')}>
              <DetailField
                label={t('rebathed')}
                value={f.number(row.rebathedCount)}
              />
              <DetailField
                label={t('exchanged')}
                value={f.number(row.exchangedCount)}
              />
              <DetailField
                label={t('refunded')}
                value={f.number(row.refundedCount)}
              />
              <DetailField label={t('lost')} value={f.number(row.lostCount)} />
              <DetailField
                label={t('avgDays')}
                value={averageLabel(row.averageDaysToResolve)}
              />
            </DetailSection>
          </DetailBody>
          {showCosts && (
            <>
              <DetailDivider />
              <DetailFooter>
                <DetailTotal
                  label={t('totalCost')}
                  currency="R$"
                  value={f.amount(row.totalCost)}
                />
              </DetailFooter>
            </>
          )}
        </DetailPanel>
      )}
    />
  )
}
