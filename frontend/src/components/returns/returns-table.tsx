'use client'

import { tagOf } from '@/lib/serial'
import { type ReactNode, useMemo } from 'react'
import { useServerPage } from '@/hooks/use-server-page'
import { useResellerFilter } from '@/hooks/use-users'
import { useReturnsPage } from '@/hooks/use-returns'
import { RETURN_STATUSES, toReturnsPageParams } from '@/lib/page-params'
import {
  Ban,
  CheckCircle2,
  MessageSquareWarning,
  PackageCheck,
  Trash2,
  Undo2
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type {
  GetAllReturnsResponse,
  GetOneReturnResponse
} from '@/hooks/use-returns'
import type { ReturnStatus } from '@/lib/api-types'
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
import { useRegisterCommandRecords } from '@/components/layout/command-menu'

export type ReturnRow = GetOneReturnResponse & {
  code: string
  itemCount: number
  modelCount: number
  models: string
  serials: string
}

type ReturnsTableProps = {
  isLoading?: boolean
  emptyState?: ReactNode
  /** Área da revendedora: esconde a coluna de revendedora e usa outra chave. */
  isReseller?: boolean
  /** Administradora: aceita, recusa em bloco, conclui e exclui. */
  isAdmin?: boolean
  /** Id de quem está logada: a revendedora criadora cancela peças e o registro. */
  userId?: string
  busy?: boolean
  /** Ação em bloco com confirmação de efeito (aceitar tudo, recusar tudo, concluir, cancelar). */
  onChangeStatus?: (ret: GetOneReturnResponse, status: ReturnStatus) => void
  /** Decisão sobre uma peça (as regras de quem pode o quê são do servidor). */
  onDecide?: (ret: GetOneReturnResponse, decision: ItemDecisionInput) => void
  /** Cancela a devolução inteira (revendedora criadora, com confirmação). */
  onCancel?: (ret: GetOneReturnResponse) => void
  onContest?: (ret: GetOneReturnResponse) => void
  onDelete?: (ret: GetOneReturnResponse) => void
}

const STATUSES = RETURN_STATUSES as unknown as ReturnStatus[]

const returnStatusStyles: Record<
  ReturnStatus,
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
  RETURNED: {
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

/** Peça que segue valendo: recusadas e canceladas ficam de fora da contagem. */
const isLive = (status: string) =>
  status !== 'REJECTED' && status !== 'CANCELLED'

const INITIAL_PAGE = { page: 1, limit: 50 }

const helper = createDataTableColumnHelper<ReturnRow>()

function ReturnStatusBadge({ status }: { status: ReturnStatus }) {
  const t = useTranslations('ReturnsTable')
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        returnStatusStyles[status]?.badge
      )}
    >
      {t(`statuses.${status}`)}
    </span>
  )
}

export function ReturnsTable({
  isLoading,
  emptyState,
  isReseller,
  isAdmin,
  userId,
  busy,
  onChangeStatus,
  onDecide,
  onCancel,
  onContest,
  onDelete
}: ReturnsTableProps) {
  const {
    items: returns,
    server,
    isLoading: isLoadingPage
  } = useServerPage({
    translate: toReturnsPageParams,
    initial: INITIAL_PAGE,
    usePage: useReturnsPage,
    statuses: STATUSES
  })
  const { options: resellerOptions, onSearch: onResellerSearch } =
    useResellerFilter(!isReseller)
  const t = useTranslations('ReturnsTable')
  const f = useFormatters()

  const rows = useMemo<ReturnRow[]>(
    () =>
      returns.map((ret) => ({
        ...ret,
        code: ret.id.slice(0, 8).toUpperCase(),
        itemCount: ret.products.filter((p) => isLive(p.status)).length,
        modelCount: new Set(ret.products.map((p) => p.productModelName.value))
          .size,
        models: [
          ...new Set(ret.products.map((p) => p.productModelName.value))
        ].join(', '),
        serials: ret.products.map((p) => p.serialNumber.value).join(' ')
      })),
    [returns]
  )

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: Undo2,
          records: rows.map((row) => ({
            id: row.id,
            label: `${t('overline')} #${row.code} · ${row.resellerName}`,
            description: `${f.date(row.createdAt)} · ${t('itemCount', { count: row.itemCount })}`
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
        helper.accessor('createdAt', {
          header: t('returnDate'),
          size: 150,
          sortFn: 'datetime',
          meta: {
            label: t('returnDate'),
            export: { format: 'date' },
            filter: { variant: 'date' },
            format: (v) => f.date(v as string)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{f.date(getValue())}</span>
          )
        }),
        helper.accessor('resellerName', {
          header: t('reseller'),
          size: 220,
          meta: {
            label: t('reseller'),
            filter: isReseller
              ? undefined
              : {
                  variant: 'select',
                  options: resellerOptions,
                  onSearch: onResellerSearch
                }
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
          header: t('status'),
          size: 130,
          meta: {
            label: t('status'),
            format: (v) => t(`statuses.${v as ReturnStatus}`),
            export: {
              value: (row: ReturnRow) => t(`statuses.${row.status}`)
            },
            filter: {
              variant: 'select',
              options: STATUSES.map((status) => ({
                value: status,
                label: t(`statuses.${status}`),
                dotClassName: returnStatusStyles[status].dot
              }))
            }
          },
          cell: ({ getValue }) => <ReturnStatusBadge status={getValue()} />
        }),
        helper.accessor('models', {
          enableSorting: false,
          header: t('models'),
          size: 240,
          meta: { label: t('models') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground truncate">{getValue()}</span>
          )
        }),
        helper.accessor('serials', {
          enableSorting: false,
          header: t('serials'),
          size: 240,
          meta: { label: t('serials') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground truncate font-mono text-xs">
              {getValue()}
            </span>
          )
        }),
        helper.accessor('itemCount', {
          header: t('items'),
          size: 100,
          meta: {
            label: t('items'),
            align: 'end',
            export: { format: 'integer' },
            format: (v) => f.number(v)
          },
          cell: ({ getValue }) => (
            <span className="tabular">{f.number(getValue())}</span>
          )
        })
      ]),
    [t, f, isReseller, resellerOptions, onResellerSearch]
  )

  const views = useMemo<DataTableView<ReturnRow>[]>(
    () => [
      { id: 'all', label: t('views.all') },
      ...STATUSES.map((status) => ({
        id: status.toLowerCase(),
        label: t(`views.${status}`),
        filter: (row: ReturnRow) => row.status === status
      }))
    ],
    [t]
  )

  const isOwner = (row: ReturnRow) => !!userId && row.resellerId === userId

  const permissionsOf = (row: ReturnRow): ItemPermissions => ({
    accept: isAdmin,
    reject: isAdmin,
    cancel: isAdmin || isOwner(row)
  })

  const rowActions = (row: ReturnRow): DataTableAction[] => {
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
          label: t('nextAction.RETURNED'),
          icon: PackageCheck,
          primary: true,
          disabled: busy,
          onSelect: () => onChangeStatus(row, 'RETURNED')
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
    if (hasOpen && (isAdmin ? onChangeStatus : isOwner(row) && onCancel)) {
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
    if (onContest && isOwner(row) && row.status === 'RETURNED') {
      actions.push({
        id: 'contest',
        label: t('contest'),
        icon: MessageSquareWarning,
        onSelect: () => onContest(row)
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
      storageKey={isReseller ? 'reseller-returns' : 'admin-returns'}
      exportFileName={t('exportFileName')}
      isLoading={isLoading || isLoadingPage}
      server={server}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'createdAt', desc: true }]}
      initialColumnVisibility={{
        code: false,
        serials: false,
        resellerName: !isReseller
      }}
      views={views}
      rowActions={rowActions}
      detailLabel={(row) => `${t('overline')} #${row.code}`}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
            {row.resellerName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.resellerName}</div>
            <div className="text-muted-foreground text-xs tabular">
              {f.date(row.createdAt)}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <div className="text-sm font-semibold tabular">
              {t('itemCount', { count: row.itemCount })}
            </div>
            <ReturnStatusBadge status={row.status} />
          </div>
        </div>
      )}
      renderDetail={(row, ctx) => (
        <DetailPanel>
          <DetailHeader
            overline={`${t('overline')} #${row.code}`}
            title={row.resellerName}
            subtitle={f.dateTime(row.createdAt)}
            onClose={ctx.close}
            onNext={ctx.next}
            onPrevious={ctx.previous}
          />
          <DetailStats
            items={[
              { label: t('date'), value: f.dateShort(row.createdAt) },
              { label: t('status'), value: t(`statuses.${row.status}`) },
              { label: t('items'), value: f.number(row.itemCount) },
              { label: t('models'), value: f.number(row.modelCount) }
            ]}
          />
          <DetailDivider />
          <DetailBody>
            <DetailSection title={t('products')}>
              {row.products.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">
                  {t('noItems')}
                </p>
              ) : (
                <>
                  <ItemDecisionList
                    doneLabel={t('doneLabel')}
                    busy={busy}
                    permissions={onDecide ? permissionsOf(row) : {}}
                    onDecide={(decision) => onDecide?.(row, decision)}
                    items={row.products.map((product) => ({
                      productId: product.productId,
                      modelName: product.productModelName.value,
                      title: product.productModelName.value,
                      subtitle: (
                        <span className="font-mono">
                          {tagOf(product.serialNumber.value)}
                        </span>
                      ),
                      status: product.status,
                      reason: product.reason
                    }))}
                  />
                  <p className="text-muted-foreground mt-3 text-xs">
                    {t('decisionsHint')}
                  </p>
                </>
              )}
            </DetailSection>
          </DetailBody>
          <DetailDivider />
          <DetailFooter>
            <DetailRow
              label={t('models')}
              value={t('modelCount', { count: row.modelCount })}
            />
            <DetailTotal
              label={t('totalItems')}
              value={f.number(row.itemCount)}
            />
            <DetailStamp
              tone={returnStatusStyles[row.status]?.tone}
              label={t(`statuses.${row.status}`)}
              description={t(`stampDescriptions.${row.status}`)}
            />
            <DetailActions actions={rowActions(row)} />
          </DetailFooter>
        </DetailPanel>
      )}
    />
  )
}
