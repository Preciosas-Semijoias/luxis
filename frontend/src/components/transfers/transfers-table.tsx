'use client'

import { tagOf } from '@/lib/serial'
import { type ReactNode, useMemo } from 'react'
import { useServerPage } from '@/hooks/use-server-page'
import { useResellerFilter } from '@/hooks/use-users'
import { useTransfersPage } from '@/hooks/use-transfers'
import { TRANSFER_STATUSES, toTransfersPageParams } from '@/lib/page-params'
import {
  ArrowRight,
  ArrowRightLeft,
  Ban,
  CheckCircle2,
  Flag,
  Redo2,
  Trash2,
  Undo2
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type {
  GetAllOwnershipTransferReturn,
  OwnershipTransferStatus
} from '@/lib/api-types'
import { isEditableStatus } from '@/lib/permissions'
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
  DetailFooter,
  DetailHeader,
  DetailPanel,
  DetailRow,
  DetailSection,
  DetailStamp,
  DetailStats,
  DetailTotal
} from '@/components/data-table/detail-panel'
import {
  type ItemDecisionInput,
  ItemDecisionList,
  type ItemPermissions
} from '@/components/common/item-decisions'
import {
  isLivePiece,
  piecesSummary,
  piecesValue,
  transferProductLabel
} from '@/components/transfers/product-label'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'

type Transfer = GetAllOwnershipTransferReturn[number]

export type TransferRow = Transfer & { code: string }

type TransfersTableProps = {
  isLoading?: boolean
  emptyState?: ReactNode
  isReseller?: boolean
  /** Id de quem está logada: define se é a doadora ou a recebedora do registro. */
  userId?: string
  /** Administradora: aceita, recusa em bloco, conclui e exclui. */
  isAdmin?: boolean
  busy?: boolean
  /** Ação em bloco com confirmação de efeito (aceitar tudo, recusar tudo, concluir, cancelar). */
  onChangeStatus?: (transfer: Transfer, status: OwnershipTransferStatus) => void
  /** Decisão sobre uma peça (as regras de quem pode o quê são do servidor). */
  onDecide?: (transfer: Transfer, decision: ItemDecisionInput) => void
  /** Cancela o registro inteiro (doadora, com confirmação). */
  onCancel?: (transfer: Transfer) => void
  /** Abre a correção de uma transferência concluída (recebedora). */
  onCorrect?: (transfer: Transfer) => void
  onDelete?: (transfer: Transfer) => void
}

const STATUSES = TRANSFER_STATUSES as unknown as OwnershipTransferStatus[]

const transferStatusStyles: Record<
  OwnershipTransferStatus,
  {
    badge: string
    dot: string
    tone: 'warning' | 'info' | 'success' | 'danger'
  }
> = {
  PENDING: {
    badge: 'bg-badge-5 text-badge-text-5',
    dot: 'bg-badge-text-5',
    tone: 'warning'
  },
  APPROVED: {
    badge: 'bg-badge-3 text-badge-text-3',
    dot: 'bg-badge-text-3',
    tone: 'info'
  },
  PARTIALLY_ACCEPTED: {
    badge: 'bg-badge-2 text-badge-text-2',
    dot: 'bg-badge-text-2',
    tone: 'info'
  },
  REJECTED: {
    badge: 'bg-badge-6 text-badge-text-6',
    dot: 'bg-badge-text-6',
    tone: 'danger'
  },
  FINISHED: {
    badge: 'bg-badge-4 text-badge-text-4',
    dot: 'bg-badge-text-4',
    tone: 'success'
  },
  CANCELLED: {
    badge: 'bg-muted text-muted-foreground',
    dot: 'bg-muted-foreground',
    tone: 'danger'
  }
}

const INITIAL_PAGE = { page: 1, limit: 50 }

const helper = createDataTableColumnHelper<TransferRow>()

function TransferStatusBadge({ status }: { status: OwnershipTransferStatus }) {
  const t = useTranslations('TransfersTable')
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        transferStatusStyles[status]?.badge
      )}
    >
      {t(`statuses.${status}`)}
    </span>
  )
}

function ResellerCell({ name }: { name: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <span className="truncate font-medium">{name}</span>
    </span>
  )
}

export function TransfersTable({
  isLoading,
  emptyState,
  isReseller,
  userId,
  isAdmin,
  busy,
  onChangeStatus,
  onDecide,
  onCancel,
  onCorrect,
  onDelete
}: TransfersTableProps) {
  const {
    items: transfers,
    server,
    isLoading: isLoadingPage
  } = useServerPage({
    translate: toTransfersPageParams,
    initial: INITIAL_PAGE,
    usePage: useTransfersPage,
    statuses: STATUSES
  })
  const { options: resellerOptions, onSearch: onResellerSearch } =
    useResellerFilter(!isReseller)
  const t = useTranslations('TransfersTable')
  const f = useFormatters()

  const rows = useMemo<TransferRow[]>(
    () =>
      transfers.map((transfer) => ({
        ...transfer,
        code: transfer.id.slice(0, 8).toUpperCase()
      })),
    [transfers]
  )

  const summaryOf = (row: TransferRow) =>
    piecesSummary(row.products, t('pieceRemoved'))

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: ArrowRightLeft,
          records: rows.map((row) => ({
            id: row.id,
            label: `${row.fromResellerName} → ${row.toResellerName}`,
            description: `${summaryOf(row).label} · ${f.date(row.transferDate)}`
          }))
        }
      : null
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('code', {
          enableSorting: false,
          header: t('code'),
          size: 120,
          meta: { label: t('code') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground font-mono text-xs">
              #{getValue()}
            </span>
          )
        }),
        helper.accessor('transferDate', {
          header: t('date'),
          size: 150,
          sortFn: 'datetime',
          meta: {
            label: t('date'),
            export: { format: 'date' },
            filter: { variant: 'date' },
            format: (v) => f.date(v as string)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{f.date(getValue())}</span>
          )
        }),
        helper.accessor(
          (row) => piecesSummary(row.products, t('pieceRemoved')).label,
          {
            id: 'product',
            enableSorting: false,
            header: t('product'),
            size: 240,
            meta: { label: t('product') },
            cell: ({ row }) => {
              const summary = piecesSummary(
                row.original.products,
                t('pieceRemoved')
              )
              return (
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate font-medium">{summary.label}</span>
                  <span className="text-muted-foreground text-xs">
                    {t('pieceCount', { count: row.original.products.length })}
                  </span>
                </span>
              )
            }
          }
        ),
        helper.accessor((row) => piecesValue(row.products), {
          id: 'salePrice',
          enableSorting: false,
          header: t('price'),
          size: 120,
          meta: {
            label: t('price'),
            format: (v) => f.currency(v)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{f.currency(getValue())}</span>
          )
        }),
        helper.accessor('fromResellerName', {
          header: t('from'),
          size: 200,
          meta: {
            label: t('from'),
            filter: isReseller
              ? undefined
              : {
                  variant: 'select',
                  options: resellerOptions,
                  onSearch: onResellerSearch
                }
          },
          cell: ({ getValue }) => <ResellerCell name={getValue()} />
        }),
        helper.accessor('toResellerName', {
          header: t('to'),
          size: 200,
          meta: {
            label: t('to'),
            filter: isReseller
              ? undefined
              : {
                  variant: 'select',
                  options: resellerOptions,
                  onSearch: onResellerSearch
                }
          },
          cell: ({ getValue }) => <ResellerCell name={getValue()} />
        }),
        helper.accessor('status', {
          header: t('status'),
          size: 150,
          meta: {
            label: t('status'),
            format: (v) => t(`statuses.${v as OwnershipTransferStatus}`),
            export: {
              value: (row: TransferRow) => t(`statuses.${row.status}`)
            },
            filter: {
              variant: 'select',
              options: STATUSES.map((status) => ({
                value: status,
                label: t(`statuses.${status}`),
                dotClassName: transferStatusStyles[status].dot
              }))
            }
          },
          cell: ({ getValue }) => <TransferStatusBadge status={getValue()} />
        })
      ]),
    [t, f, isReseller, resellerOptions, onResellerSearch]
  )

  const views = useMemo<DataTableView<TransferRow>[]>(
    () => [
      { id: 'all', label: t('views.all') },
      ...STATUSES.map((status) => ({
        id: status.toLowerCase(),
        label: t(`views.${status}`),
        filter: (row: TransferRow) => row.status === status
      }))
    ],
    [t]
  )

  const isDonor = (row: TransferRow) =>
    !!userId && row.fromResellerId === userId
  const isReceiver = (row: TransferRow) =>
    !!userId && row.toResellerId === userId

  const permissionsOf = (row: TransferRow): ItemPermissions => ({
    accept: isAdmin,
    reject: isAdmin || isReceiver(row),
    cancel: isAdmin || isDonor(row)
  })

  const rowActions = (row: TransferRow): DataTableAction[] => {
    const actions: DataTableAction[] = []
    const hasPending = row.products.some((p) => p.status === 'PENDING')
    const hasOpen = row.products.some(
      (p) => p.status === 'PENDING' || p.status === 'ACCEPTED'
    )
    const hasAccepted = row.products.some((p) => p.status === 'ACCEPTED')

    if (isAdmin && onChangeStatus) {
      if (hasPending) {
        actions.push({
          id: 'accept-all',
          label: t('nextAction.APPROVED'),
          icon: CheckCircle2,
          primary: true,
          disabled: busy,
          onSelect: () => onChangeStatus(row, 'APPROVED')
        })
      } else if (hasAccepted) {
        actions.push({
          id: 'finish',
          label: t('nextAction.FINISHED'),
          icon: Flag,
          primary: true,
          disabled: busy,
          onSelect: () => onChangeStatus(row, 'FINISHED')
        })
      }
      if (hasOpen) {
        actions.push({
          id: 'reject-all',
          label: t('rejectAll'),
          icon: Ban,
          disabled: busy,
          onSelect: () => onChangeStatus(row, 'REJECTED')
        })
      }
    }
    if (hasOpen && (isAdmin ? onChangeStatus : isDonor(row) && onCancel)) {
      actions.push({
        id: 'cancel',
        label: t('cancelAll'),
        icon: Undo2,
        disabled: busy,
        onSelect: () =>
          isAdmin && onChangeStatus
            ? onChangeStatus(row, 'CANCELLED')
            : onCancel?.(row)
      })
    }
    if (
      onCorrect &&
      isReceiver(row) &&
      row.status === 'FINISHED' &&
      !row.correctedById &&
      row.products.some((p) => p.status === 'DONE')
    ) {
      actions.push({
        id: 'correct',
        label: t('correct'),
        icon: Redo2,
        onSelect: () => onCorrect(row)
      })
    }
    if (onDelete) {
      actions.push({
        id: 'delete',
        label: t('delete'),
        icon: Trash2,
        destructive: true,
        separator: true,
        disabled: !isEditableStatus(row.status),
        onSelect: () => onDelete(row)
      })
    }
    return actions
  }

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey={isReseller ? 'reseller-transfers' : 'admin-transfers'}
      exportFileName={t('exportFileName')}
      isLoading={isLoading || isLoadingPage}
      server={server}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'transferDate', desc: true }]}
      initialColumnVisibility={{ code: false }}
      views={views}
      rowActions={rowActions}
      detailLabel={(row) => `${t('overline')} #${row.code}`}
      renderMobileItem={(row) => {
        const summary = summaryOf(row)
        return (
          <div className="flex items-center gap-3">
            <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full">
              <ArrowRightLeft className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">
                {row.fromResellerName} → {row.toResellerName}
              </div>
              <div className="text-muted-foreground tabular text-xs">
                {f.date(row.transferDate)} · {summary.label}
                {row.products.length > 1 &&
                  ` ${t('moreItems', { count: row.products.length - 1 })}`}
                {` · ${f.currency(piecesValue(row.products))}`}
              </div>
            </div>
            <TransferStatusBadge status={row.status} />
          </div>
        )
      }}
      renderDetail={(row, ctx) => {
        const live = row.products.filter(isLivePiece).length
        const done = row.products.filter((p) => p.status === 'DONE').length
        return (
          <DetailPanel>
            <DetailHeader
              overline={`${t('overline')} #${row.code}`}
              title={
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">{row.fromResellerName}</span>
                  <ArrowRight className="text-muted-foreground size-4 shrink-0" />
                  <span className="truncate">{row.toResellerName}</span>
                </span>
              }
              subtitle={f.dateTime(row.transferDate)}
              onClose={ctx.close}
              onNext={ctx.next}
              onPrevious={ctx.previous}
            />
            <DetailStats
              items={[
                { label: t('dateShort'), value: f.dateShort(row.transferDate) },
                { label: t('status'), value: t(`statuses.${row.status}`) },
                { label: t('items'), value: f.number(live) },
                { label: t('since'), value: f.relative(row.transferDate) }
              ]}
            />
            <DetailDivider />
            <DetailBody>
              <DetailSection
                title={t('pieces')}
                aside={
                  done > 0 ? (
                    <span>
                      {t('partialSummary', {
                        done,
                        total: row.products.length
                      })}
                    </span>
                  ) : undefined
                }
              >
                <ItemDecisionList
                  doneLabel={t('doneLabel')}
                  busy={busy}
                  permissions={onDecide ? permissionsOf(row) : {}}
                  onDecide={(decision) => onDecide?.(row, decision)}
                  items={row.products.map((product) => ({
                    productId: product.productId,
                    modelName: product.modelName,
                    title: transferProductLabel(product, t('pieceRemoved')),
                    subtitle: product.modelName
                      ? `${tagOf(product.serialNumber)}${product.salePrice ? ` · ${f.currency(product.salePrice)}` : ''}`
                      : undefined,
                    status: product.status,
                    reason: product.reason
                  }))}
                />
                {(row.correctsId || row.correctedById) && (
                  <p className="mt-3 text-xs font-medium">
                    {row.correctsId &&
                      t('correctsOf', {
                        code: row.correctsId.slice(0, 8).toUpperCase()
                      })}
                    {row.correctedById &&
                      t('correctedBy', {
                        code: row.correctedById.slice(0, 8).toUpperCase()
                      })}
                  </p>
                )}
                <p className="text-muted-foreground mt-3 text-xs">
                  {t('decisionsHint')}
                </p>
              </DetailSection>
            </DetailBody>
            <DetailDivider />
            <DetailFooter>
              <DetailTotal label={t('totalItems')} value={f.number(live)} />
              <DetailRow
                label={t('price')}
                value={f.currency(piecesValue(row.products))}
              />
              <DetailStamp
                tone={transferStatusStyles[row.status]?.tone}
                label={t(`statuses.${row.status}`)}
                description={t(`stampDescriptions.${row.status}`)}
              />
              <DetailActions actions={rowActions(row)} />
            </DetailFooter>
          </DetailPanel>
        )
      }}
    />
  )
}
