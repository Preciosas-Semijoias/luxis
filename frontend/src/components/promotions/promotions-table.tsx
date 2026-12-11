'use client'

import { useMemo } from 'react'
import { Pencil, Tag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { PromotionDto } from '@/api/model'
import {
  type DataTableAction,
  DataTable
} from '@/components/data-table/data-table'
import { createDataTableColumnHelper } from '@/components/data-table/features'
import { PromotionDetailPanel } from '@/components/promotions/promotion-detail-panel'
import { PromotionStatusChip } from '@/components/promotions/promotion-status-chip'
import { usePromotionsPage } from '@/hooks/use-promotions'
import { useServerPage } from '@/hooks/use-server-page'
import {
  PROMOTION_STATUSES,
  type PromotionStatus,
  promotionStatusClass,
  toPromotionsPageParams
} from '@/lib/promotions'
import { useFormatters } from '@/lib/use-formatters'

export type PromotionRow = PromotionDto & {
  /** "01/12/2026 – 31/12/2026", para busca/exportação. */
  window: string
  /** "consumidas / reservadas / limite" somando os alvos com limite. */
  usage: string
}

const INITIAL_PAGE = { page: 1, limit: 50 }
const MAX_TARGETS_SHOWN = 2
const helper = createDataTableColumnHelper<PromotionRow>()

/** Consumidas / reservadas / limite dos alvos que têm limite; traço se nenhum tem. */
export function usageOf(promotion: PromotionDto) {
  const limited = promotion.targets.filter((t) => t.unitLimit !== null)
  if (limited.length === 0) return null
  const sum = (pick: (t: PromotionDto['targets'][number]) => number) =>
    limited.reduce((acc, t) => acc + pick(t), 0)
  return {
    consumed: sum((t) => t.consumed),
    reserved: sum((t) => t.reserved),
    limit: sum((t) => t.unitLimit ?? 0)
  }
}

type Props = {
  onEdit: (promotion: PromotionDto) => void
  onEnd: (id: string) => Promise<unknown>
  onDuplicate: (id: string) => Promise<unknown>
  emptyState?: React.ReactNode
}

/** Lista de promoções (admin): estado em chip, janela, alvos e consumo; painel de detalhe. */
export function PromotionsTable({
  onEdit,
  onEnd,
  onDuplicate,
  emptyState
}: Props) {
  const t = useTranslations('Promotions')
  const tStatuses = useTranslations('Promotions.statuses')
  const f = useFormatters()

  const {
    items: promotions,
    server,
    isLoading
  } = useServerPage({
    translate: toPromotionsPageParams,
    initial: INITIAL_PAGE,
    usePage: usePromotionsPage
  })

  const targetNames = (promotion: PromotionDto) =>
    promotion.targets.map(
      (target) =>
        target.productModelName ?? target.categoryName ?? t('allCatalog')
    )
  const usageText = (promotion: PromotionDto) => {
    const usage = usageOf(promotion)
    return usage
      ? `${usage.consumed} / ${usage.reserved} / ${usage.limit}`
      : '—'
  }

  const rows = useMemo<PromotionRow[]>(
    () =>
      promotions.map((promotion) => ({
        ...promotion,
        window: `${f.date(promotion.startsAt)} – ${f.date(promotion.endsAt)}`,
        usage: usageText(promotion)
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [promotions, f]
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('name', {
          enableSorting: false,
          header: t('name'),
          size: 260,
          meta: { label: t('name') },
          cell: ({ getValue }) => (
            <span className="truncate font-medium">{getValue()}</span>
          )
        }),
        helper.accessor('status', {
          enableSorting: false,
          header: t('status'),
          size: 130,
          meta: {
            label: t('status'),
            format: (v) => tStatuses(v as PromotionStatus),
            export: {
              value: (row: PromotionRow) => tStatuses(row.status)
            },
            filter: {
              variant: 'select',
              options: PROMOTION_STATUSES.map((status) => ({
                value: status,
                label: tStatuses(status),
                dotClassName: promotionStatusClass[status].split(' ')[0]
              }))
            }
          },
          cell: ({ getValue }) => <PromotionStatusChip status={getValue()} />
        }),
        helper.accessor('campaignName', {
          enableSorting: false,
          header: t('campaign'),
          size: 170,
          meta: {
            label: t('campaign'),
            format: (v) => (v ? String(v) : '—')
          },
          cell: ({ getValue }) =>
            getValue() ? (
              <span
                data-testid="campaign-chip"
                className="bg-secondary text-secondary-foreground truncate rounded-full px-2 py-0.5 text-xs font-medium"
              >
                {getValue()}
              </span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )
        }),
        helper.accessor('window', {
          enableSorting: false,
          header: t('window'),
          size: 230,
          meta: { label: t('window') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">{getValue()}</span>
          )
        }),
        helper.accessor('targets', {
          enableSorting: false,
          header: t('targets'),
          size: 260,
          meta: {
            label: t('targets'),
            export: {
              value: (row: PromotionRow) => targetNames(row).join(', ')
            }
          },
          cell: ({ row }) => {
            const names = targetNames(row.original)
            const shown = names.slice(0, MAX_TARGETS_SHOWN).join(', ')
            const more = names.length - MAX_TARGETS_SHOWN
            return (
              <span
                className="flex min-w-0 items-center gap-2"
                title={names.join(', ')}
              >
                <span className="truncate">{shown}</span>
                {more > 0 && (
                  <span className="bg-muted text-muted-foreground shrink-0 rounded-full px-1.5 text-xs tabular">
                    +{more}
                  </span>
                )}
              </span>
            )
          }
        }),
        helper.accessor('usage', {
          enableSorting: false,
          header: t('usage'),
          size: 150,
          meta: { label: t('usage') },
          cell: ({ getValue }) => (
            <span className="tabular" title={t('usageHint')}>
              {getValue()}
            </span>
          )
        })
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, tStatuses]
  )

  const rowActions = (row: PromotionRow): DataTableAction[] => [
    {
      id: 'edit',
      label: t('edit'),
      icon: Pencil,
      primary: true,
      onSelect: () => onEdit(row)
    }
  ]

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey="admin-promotions"
      exportFileName={t('exportFileName')}
      isLoading={isLoading}
      server={server}
      searchPlaceholder={t('search')}
      rowActions={rowActions}
      detailLabel={(row) => `${t('overline')} ${row.name}`}
      emptyState={
        emptyState ?? (
          <div className="text-muted-foreground flex flex-col items-center gap-2 p-8 text-center text-sm">
            <Tag className="size-6" />
            {t('empty')}
          </div>
        )
      }
      renderMobileItem={(row) => (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.name}</div>
            <div className="text-muted-foreground truncate text-xs tabular">
              {row.window}
            </div>
            <div className="text-muted-foreground truncate text-xs">
              {[
                targetNames(row).join(', '),
                row.usage !== '—' && row.usage,
                row.campaignName
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
          <PromotionStatusChip status={row.status} />
        </div>
      )}
      renderDetail={(row, ctx) => (
        <PromotionDetailPanel
          promotion={row}
          onClose={ctx.close}
          onNext={ctx.next}
          onPrevious={ctx.previous}
          onEdit={onEdit}
          onEnd={onEnd}
          onDuplicate={onDuplicate}
        />
      )}
    />
  )
}
