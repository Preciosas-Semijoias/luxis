'use client'

import { useCallback, useMemo, useState } from 'react'
import {
  CheckLine,
  Coins,
  CreditCard,
  DollarSign,
  Download,
  FilePen,
  Loader2,
  type LucideIcon,
  type LucideProps,
  Pencil,
  Receipt,
  Repeat,
  Trash2,
  Zap
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { type GetOneSaleResponse, useSalesPage } from '@/hooks/use-sales'
import { toSalesPageParams } from '@/components/sales/sales-query'
import { cn } from '@/lib/utils'
import { formatBrPhone } from '@/lib/format-phone'
import { useFormatters } from '@/lib/use-formatters'
import {
  type DataTableAction,
  type DataTableServerQuery,
  type DataTableView,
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
  DetailStamp,
  DetailStats,
  DetailTotal,
  IconAction
} from '@/components/data-table/detail-panel'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'
import { generateSaleReceiptPdf } from '@/components/sales/generate-sale-receipt-pdf'

export type SaleRow = GetOneSaleResponse & {
  customerPhoneLabel: string
  total: number
  subtotal: number
  itemCount: number
  isCash: boolean
  installmentsLabel: string
}

type SalesTableProps = {
  /** Admin: revendedoras para o filtro (id + nome). */
  /** Filtro de revendedora (admin): opções e busca no servidor. */
  resellerFilter?: {
    options: { label: string; value: string }[]
    onSearch: (term: string) => void
  }
  isLoading?: boolean
  emptyState?: React.ReactNode
  onEdit?: (sale: GetOneSaleResponse) => void
  onEditStatus?: (sale: GetOneSaleResponse) => void
  onConfirm?: (sale: GetOneSaleResponse) => void
  onMarkInstallmentPaid?: (sale: GetOneSaleResponse) => void
  onDelete?: (sale: GetOneSaleResponse) => void
  showReseller?: boolean
}

const EMPTY: never[] = []

const helper = createDataTableColumnHelper<SaleRow>()

type SaleStatus = GetOneSaleResponse['status']
type PaymentMethod = GetOneSaleResponse['paymentMethod']

const SALE_STATUSES: SaleStatus[] = [
  'PENDING',
  'INSTALLMENTS_PENDING',
  'INSTALLMENTS_OVERDUE',
  'INSTALLMENTS_PAID',
  'CONFIRMED',
  'CANCELLED'
]

const PAYMENT_METHODS: PaymentMethod[] = [
  'CASH',
  'PIX',
  'DEBIT',
  'CREDIT',
  'EXCHANGE'
]

// Mesmo mapeamento de cores usado antes nos badges de status
const statusBadgeClass: Record<SaleStatus, string> = {
  INSTALLMENTS_OVERDUE: 'bg-badge-3 text-badge-text-3',
  CANCELLED: 'bg-badge-6 text-badge-text-6',
  INSTALLMENTS_PAID: 'bg-badge-4 text-badge-text-4',
  PENDING: 'bg-badge-5 text-badge-text-5',
  INSTALLMENTS_PENDING: 'bg-badge-5 text-badge-text-5',
  CONFIRMED: 'bg-badge-2 text-badge-text-2'
}

const statusDotClass: Record<SaleStatus, string> = {
  INSTALLMENTS_OVERDUE: 'bg-badge-text-3',
  CANCELLED: 'bg-badge-text-6',
  INSTALLMENTS_PAID: 'bg-badge-text-4',
  PENDING: 'bg-badge-text-5',
  INSTALLMENTS_PENDING: 'bg-badge-text-5',
  CONFIRMED: 'bg-badge-text-2'
}

const statusStampTone = {
  PENDING: 'warning',
  CANCELLED: 'danger',
  INSTALLMENTS_OVERDUE: 'danger',
  INSTALLMENTS_PAID: 'success',
  CONFIRMED: 'success',
  INSTALLMENTS_PENDING: 'info'
} as const satisfies Record<SaleStatus, string>

const paymentIcons: Record<PaymentMethod, LucideIcon> = {
  DEBIT: CreditCard,
  CREDIT: CreditCard,
  CASH: DollarSign,
  PIX: Zap,
  EXCHANGE: Repeat
}

const paymentIconClass: Record<PaymentMethod, string> = {
  DEBIT: 'fill-cyan-100 text-cyan-600',
  CREDIT: 'text-amber-600',
  CASH: 'text-green-600',
  PIX: 'text-blue-600',
  EXCHANGE: 'text-purple-600'
}

const SpinningLoader = ((props: LucideProps) => (
  <Loader2 {...props} className={cn('animate-spin', props.className)} />
)) as unknown as LucideIcon

export function SalesTable({
  resellerFilter,
  isLoading,
  emptyState,
  onEdit,
  onEditStatus,
  onConfirm,
  onMarkInstallmentPaid,
  onDelete,
  showReseller = true
}: SalesTableProps) {
  const locale = useLocale()
  const t = useTranslations('SalesTable')
  const tConfirmation = useTranslations('SaleConfirmation')
  const tReceipt = useTranslations('ReceiptPreview')
  const f = useFormatters()
  const [downloadingSaleId, setDownloadingSaleId] = useState<string | null>(
    null
  )

  const statusLabel = (status: SaleStatus) =>
    tConfirmation(`statuses.${status}`)
  const paymentLabel = (method: PaymentMethod) =>
    tConfirmation(`paymentMethods.${method}`)

  const handleDownloadReceipt = async (sale: GetOneSaleResponse) => {
    try {
      setDownloadingSaleId(sale.id)

      // Gerar nome do arquivo com data e hora
      const now = new Date()
      const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '')
      const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, '')
      const fileName = `comprovante-${dateStr}-${timeStr}-preciosas.pdf`

      // google-libphonenumber só é carregada quando o PDF é gerado
      const { PhoneNumberUtil } = await import('google-libphonenumber')
      const phoneUtil = PhoneNumberUtil.getInstance()
      const blob = await generateSaleReceiptPdf(sale, phoneUtil, locale, {
        title: tReceipt('pdf.title'),
        saleDate: t('saleDate'),
        customer: tConfirmation('customer'),
        paymentMethod: tConfirmation('paymentMethod'),
        totalProducts: tConfirmation('totalProducts'),
        item: tConfirmation('item'),
        items: tConfirmation('items'),
        installments: tReceipt('pdf.installments'),
        interval: tReceipt('pdf.interval'),
        days: tReceipt('pdf.days'),
        products: t('products'),
        serialNumber: tConfirmation('serialNumber'),
        totalSale: tConfirmation('saleTotal'),
        generatedAt: tReceipt('pdf.generatedAt'),
        at: tReceipt('pdf.at'),
        renderError: tReceipt('pdf.renderError'),
        paymentMethods: {
          CASH: tConfirmation('paymentMethods.CASH'),
          PIX: tConfirmation('paymentMethods.PIX'),
          DEBIT: tConfirmation('paymentMethods.DEBIT'),
          CREDIT: tConfirmation('paymentMethods.CREDIT'),
          EXCHANGE: tConfirmation('paymentMethods.EXCHANGE')
        }
      })

      // Criar link de download
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)

      toast.success(tConfirmation('downloadSuccess'))
    } catch (error) {
      console.error('Erro ao gerar PDF:', error)
      toast.error(tConfirmation('downloadError'))
    } finally {
      setDownloadingSaleId(null)
    }
  }

  // Página, busca, filtros, ordenação e abas vêm do banco (modo servidor).
  const [query, setQuery] = useState<DataTableServerQuery>()
  const onQueryChange = useCallback(
    (next: DataTableServerQuery) => setQuery(next),
    []
  )
  const params = useMemo(
    () => (query ? toSalesPageParams(query) : { page: 1, limit: 50 }),
    [query]
  )
  const {
    data: page,
    isLoading: isLoadingPage,
    isFetching
  } = useSalesPage(params, !!query)
  const sales = page?.items ?? EMPTY
  const server = useMemo(() => {
    // Sem página ainda, o modo servidor segue ativo: é ele que dispara a 1ª consulta.
    const counts = (page?.statusCounts ?? {}) as Record<string, number>
    const sum = (...statuses: SaleStatus[]) =>
      statuses.reduce((acc, status) => acc + (counts[status] ?? 0), 0)
    return {
      total: page?.total ?? 0,
      fetching: isFetching,
      onQueryChange,
      viewCounts: {
        all: sum(...SALE_STATUSES),
        pending: sum('PENDING'),
        'open-installments': sum(
          'INSTALLMENTS_PENDING',
          'INSTALLMENTS_OVERDUE'
        ),
        overdue: sum('INSTALLMENTS_OVERDUE'),
        settled: sum('INSTALLMENTS_PAID', 'CONFIRMED'),
        cancelled: sum('CANCELLED')
      },
      totals: { total: Number(page?.totals.totalAmount) || 0 }
    }
  }, [page, isFetching, onQueryChange])

  const rows = useMemo<SaleRow[]>(
    () =>
      sales.map((sale) => {
        const isCash =
          sale.installmentsInterval === 0 && sale.numberInstallments === 1
        return {
          ...sale,
          customerPhoneLabel: formatBrPhone(sale.customerPhone),
          total: Number(sale.totalAmount) || 0,
          subtotal: sale.products.reduce(
            (acc, product) => acc + (Number(product.salePrice) || 0),
            0
          ),
          itemCount: sale.products.length,
          isCash,
          installmentsLabel: isCash
            ? t('cashSale')
            : `${sale.installmentsPaid}/${sale.numberInstallments}`
        }
      }),
    [sales, t]
  )

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: Receipt,
          records: rows.map((row) => ({
            id: row.id,
            label: row.customerName,
            description: `${f.date(row.saleDate)} · ${f.currency(row.total)}`
          }))
        }
      : null
  )

  const renderStatus = (status: SaleStatus) => (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        statusBadgeClass[status]
      )}
    >
      {statusLabel(status)}
    </span>
  )

  const renderPayment = (method: PaymentMethod) => {
    const Icon = paymentIcons[method]
    return (
      <span className="inline-flex items-center gap-1.5">
        {Icon && <Icon className={cn('size-4', paymentIconClass[method])} />}
        <span className="leading-none">{paymentLabel(method)}</span>
      </span>
    )
  }

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('saleDate', {
          header: t('saleDate'),
          size: 130,
          sortFn: 'datetime',
          meta: {
            label: t('saleDate'),
            export: { format: 'date' },
            filter: { variant: 'date' },
            format: (v) => f.date(v as string)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{f.date(getValue())}</span>
          )
        }),
        ...(showReseller
          ? [
              helper.accessor('resellerName', {
                header: t('reseller'),
                size: 180,
                enableSorting: false,
                meta: {
                  label: t('reseller'),
                  filter: {
                    variant: 'select',
                    options: resellerFilter?.options,
                    onSearch: resellerFilter?.onSearch
                  }
                },
                cell: ({ getValue }) => (
                  <span className="text-muted-foreground truncate">
                    {getValue()}
                  </span>
                )
              })
            ]
          : []),
        helper.accessor('customerName', {
          header: t('customer'),
          size: 240,
          meta: { label: t('customer') },
          cell: ({ row }) => (
            <span className="flex items-center gap-2.5">
              <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                {row.original.customerName.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {row.original.customerName}
                </span>
                <span className="text-muted-foreground block truncate text-xs tabular">
                  {row.original.customerPhoneLabel}
                </span>
              </span>
            </span>
          )
        }),
        helper.accessor('customerPhoneLabel', {
          header: t('customerPhone'),
          enableSorting: false,
          size: 160,
          meta: { label: t('customerPhone') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">{getValue()}</span>
          )
        }),
        helper.accessor('itemCount', {
          header: t('products'),
          enableSorting: false,
          size: 110,
          meta: {
            label: t('products'),
            align: 'end',
            export: { format: 'integer' },
            format: (v) => f.number(v)
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">
              {f.number(getValue())}
            </span>
          )
        }),
        helper.accessor('paymentMethod', {
          header: t('paymentMethod'),
          size: 160,
          meta: {
            label: t('paymentMethod'),
            format: (v) => paymentLabel(v as PaymentMethod),
            export: {
              value: (row: SaleRow) => paymentLabel(row.paymentMethod)
            },
            filter: {
              variant: 'select',
              options: PAYMENT_METHODS.map((method) => ({
                label: paymentLabel(method),
                value: method,
                icon: paymentIcons[method]
              }))
            }
          },
          cell: ({ getValue }) => renderPayment(getValue())
        }),
        helper.accessor('status', {
          header: t('status'),
          size: 190,
          meta: {
            label: t('status'),
            format: (v) => statusLabel(v as SaleStatus),
            export: { value: (row: SaleRow) => statusLabel(row.status) },
            filter: {
              variant: 'select',
              options: SALE_STATUSES.map((status) => ({
                label: statusLabel(status),
                value: status,
                dotClassName: statusDotClass[status]
              }))
            }
          },
          cell: ({ getValue }) => renderStatus(getValue())
        }),
        helper.accessor('installmentsLabel', {
          id: 'installments',
          header: t('installments'),
          enableSorting: false,
          size: 150,
          meta: { label: t('installments'), align: 'end' },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">{getValue()}</span>
          )
        }),
        helper.accessor('total', {
          header: t('totalAmount'),
          size: 150,
          meta: {
            label: t('totalAmount'),
            align: 'end',
            export: { format: 'currency' },
            filter: { variant: 'range', format: f.currencyCompact },
            footerSum: true,
            format: f.currency
          },
          cell: ({ getValue }) => (
            <span className="font-medium tabular">
              {f.currency(getValue())}
            </span>
          )
        })
      ]),
    [t, tConfirmation, f, showReseller, resellerFilter]
  )

  const views = useMemo<DataTableView<SaleRow>[]>(
    () => [
      { id: 'all', label: t('views.all') },
      {
        id: 'pending',
        label: t('views.pending'),
        filter: (row) => row.status === 'PENDING'
      },
      {
        id: 'open-installments',
        label: t('views.openInstallments'),
        filter: (row) =>
          row.status === 'INSTALLMENTS_PENDING' ||
          row.status === 'INSTALLMENTS_OVERDUE'
      },
      {
        id: 'overdue',
        label: t('views.overdue'),
        filter: (row) => row.status === 'INSTALLMENTS_OVERDUE'
      },
      {
        id: 'settled',
        label: t('views.settled'),
        filter: (row) =>
          row.status === 'INSTALLMENTS_PAID' || row.status === 'CONFIRMED'
      },
      {
        id: 'cancelled',
        label: t('views.cancelled'),
        filter: (row) => row.status === 'CANCELLED'
      }
    ],
    [t]
  )

  const rowActions = (row: SaleRow): DataTableAction[] => {
    const isPending = row.status === 'PENDING'
    const hasOpenInstallments =
      row.status === 'INSTALLMENTS_PENDING' ||
      row.status === 'INSTALLMENTS_OVERDUE'
    const isDownloading = downloadingSaleId === row.id
    const primaryId =
      isPending && onConfirm
        ? 'confirm'
        : hasOpenInstallments && onMarkInstallmentPaid
          ? 'installment'
          : 'receipt'

    const actions: DataTableAction[] = []
    if (onConfirm)
      actions.push({
        id: 'confirm',
        label: t('confirm'),
        icon: CheckLine,
        disabled: !isPending,
        onSelect: () => onConfirm(row)
      })
    if (onMarkInstallmentPaid)
      actions.push({
        id: 'installment',
        label: t('confirmInstallment'),
        icon: Coins,
        disabled: !hasOpenInstallments,
        onSelect: () => onMarkInstallmentPaid(row)
      })
    actions.push({
      id: 'receipt',
      label: isDownloading ? t('generating') : t('downloadReceipt'),
      icon: isDownloading ? SpinningLoader : Download,
      disabled: isDownloading,
      onSelect: () => handleDownloadReceipt(row)
    })
    if (onEdit)
      actions.push({
        id: 'edit',
        label: t('editInfo'),
        icon: FilePen,
        separator: true,
        disabled: !isPending,
        onSelect: () => onEdit(row)
      })
    if (onEditStatus)
      actions.push({
        id: 'status',
        label: t('editStatus'),
        icon: Pencil,
        separator: !onEdit,
        disabled: row.status === 'INSTALLMENTS_PAID',
        onSelect: () => onEditStatus(row)
      })
    if (onDelete)
      actions.push({
        id: 'delete',
        label: t('delete'),
        icon: Trash2,
        destructive: true,
        separator: true,
        disabled: !isPending,
        onSelect: () => onDelete(row)
      })

    return actions.map((action) =>
      action.id === primaryId ? { ...action, primary: true } : action
    )
  }

  const stampDescription = (row: SaleRow) => {
    const remaining = Math.max(row.numberInstallments - row.installmentsPaid, 0)
    switch (row.status) {
      case 'INSTALLMENTS_PENDING':
        return t('stampDescriptions.INSTALLMENTS_PENDING', {
          paid: row.installmentsPaid,
          total: row.numberInstallments
        })
      case 'INSTALLMENTS_OVERDUE':
        return t('stampDescriptions.INSTALLMENTS_OVERDUE', {
          count: remaining
        })
      default:
        return t(`stampDescriptions.${row.status}`)
    }
  }

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey={showReseller ? 'admin-sales' : 'reseller-sales'}
      exportFileName={t('exportFileName')}
      isLoading={isLoading || isLoadingPage || !query}
      server={server}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'saleDate', desc: true }]}
      initialColumnVisibility={{ customerPhoneLabel: false }}
      views={views}
      rowActions={rowActions}
      detailLabel={(row) => row.customerName}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
            {row.customerName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.customerName}</div>
            <div className="text-muted-foreground truncate text-xs tabular">
              {f.date(row.saleDate)}
              {showReseller && row.resellerName ? ` · ${row.resellerName}` : ''}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <div className="text-sm font-semibold tabular">
              {f.currency(row.total)}
            </div>
            {renderStatus(row.status)}
          </div>
        </div>
      )}
      renderDetail={(row, ctx) => {
        const remaining = Math.max(
          row.numberInstallments - row.installmentsPaid,
          0
        )
        const installmentValue = row.total / Math.max(row.numberInstallments, 1)
        const adjustment = row.total - row.subtotal
        return (
          <DetailPanel>
            <DetailHeader
              overline={showReseller ? row.resellerName : t('overline')}
              title={row.customerName}
              subtitle={row.customerPhoneLabel}
              onClose={ctx.close}
              onNext={ctx.next}
              onPrevious={ctx.previous}
              actions={
                onEdit &&
                row.status === 'PENDING' && (
                  <IconAction label={t('editInfo')} onClick={() => onEdit(row)}>
                    <Pencil />
                  </IconAction>
                )
              }
            />
            <DetailStats
              items={[
                { label: t('date'), value: f.dateShort(row.saleDate) },
                {
                  label: t('payment'),
                  value: paymentLabel(row.paymentMethod)
                },
                { label: t('installmentsShort'), value: row.installmentsLabel },
                { label: t('items'), value: f.number(row.itemCount) }
              ]}
            />
            <DetailDivider />
            <DetailBody>
              <DetailSection
                title={t('products')}
                aside={
                  <>
                    <span>{t('qty')}</span>
                    <span>{t('price')}</span>
                  </>
                }
              >
                {row.products.length === 0 ? (
                  <p className="text-muted-foreground py-6 text-center text-sm">
                    {t('noProducts')}
                  </p>
                ) : (
                  <DetailList>
                    {row.products.map((product) => (
                      <DetailListItem
                        key={product.id}
                        title={product.modelName}
                        subtitle={
                          <span className="font-mono">
                            {product.serialNumber}
                          </span>
                        }
                        quantity={1}
                        value={f.currency(product.salePrice)}
                      />
                    ))}
                  </DetailList>
                )}
              </DetailSection>
            </DetailBody>
            <DetailDivider />
            <DetailFooter>
              <div className="space-y-1.5">
                <DetailRow
                  label={t('subtotal')}
                  value={f.currency(row.subtotal)}
                />
                {Math.abs(adjustment) >= 0.01 && (
                  <DetailRow
                    label={t('adjustment')}
                    value={f.currency(adjustment)}
                    tone={adjustment < 0 ? 'negative' : 'accent'}
                  />
                )}
                <DetailRow
                  label={t('installmentsShort')}
                  value={
                    row.isCash
                      ? t('cashSale')
                      : t('installmentsPlan', {
                          count: row.numberInstallments,
                          value: f.currency(installmentValue),
                          days: row.installmentsInterval
                        })
                  }
                />
                {!row.isCash && row.status !== 'CANCELLED' && (
                  <DetailRow
                    label={t('outstanding')}
                    value={f.currency(installmentValue * remaining)}
                    tone={
                      remaining === 0
                        ? 'positive'
                        : row.status === 'INSTALLMENTS_OVERDUE'
                          ? 'negative'
                          : 'accent'
                    }
                  />
                )}
              </div>
              <DetailTotal
                label={t('total')}
                currency="R$"
                value={f.amount(row.total)}
              />
              <DetailStamp
                tone={statusStampTone[row.status]}
                label={t(`stamps.${row.status}`)}
                description={stampDescription(row)}
              />
              <DetailActions actions={rowActions(row)} />
            </DetailFooter>
          </DetailPanel>
        )
      }}
    />
  )
}
