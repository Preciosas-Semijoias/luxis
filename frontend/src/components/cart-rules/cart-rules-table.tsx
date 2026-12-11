'use client'

import { useMemo } from 'react'
import { Pencil, TicketPercent } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { CartRuleDto } from '@/api/model'
import { CartRuleDetailPanel } from '@/components/cart-rules/cart-rule-detail-panel'
import { CartRuleStatusChip } from '@/components/cart-rules/cart-rule-status-chip'
import {
  type DataTableAction,
  DataTable
} from '@/components/data-table/data-table'
import { createDataTableColumnHelper } from '@/components/data-table/features'
import { useCartRulesPage } from '@/hooks/use-cart-rules'
import { useServerPage } from '@/hooks/use-server-page'
import {
  CART_RULE_KINDS,
  CART_RULE_STATUSES,
  type CartRuleKind,
  type CartRuleStatus,
  cartRuleStatusClass,
  toCartRulesPageParams
} from '@/lib/cart-rules'
import { useFormatters } from '@/lib/use-formatters'

export type CartRuleRow = Omit<CartRuleDto, 'usage'> & {
  /** "01/12/2026 – 31/12/2026", para busca/exportação. */
  window: string
  /** "consumidos / reservados / limite". */
  usage: string
  /** Os usos originais, para devolver a regra inteira ao painel e à edição. */
  usageData: CartRuleDto['usage']
}

/** Tira os campos de exibição da linha e devolve a regra do servidor. */
function toRule({
  window: _w,
  usage: _u,
  usageData,
  ...rule
}: CartRuleRow): CartRuleDto {
  return { ...rule, usage: usageData }
}

const INITIAL_PAGE = { page: 1, limit: 50 }
const helper = createDataTableColumnHelper<CartRuleRow>()

type Props = {
  onEdit: (rule: CartRuleDto) => void
  onEnd: (id: string) => Promise<unknown>
  onDuplicate: (id: string) => Promise<unknown>
}

/** Lista de regras e cupons (admin): tipo, código, estado, janela e usos; painel de detalhe. */
export function CartRulesTable({ onEdit, onEnd, onDuplicate }: Props) {
  const t = useTranslations('CartRules')
  const tStatuses = useTranslations('CartRules.statuses')
  const tKinds = useTranslations('CartRules.kinds')
  const f = useFormatters()

  const {
    items: rules,
    server,
    isLoading
  } = useServerPage({
    translate: toCartRulesPageParams,
    initial: INITIAL_PAGE,
    usePage: useCartRulesPage
  })

  const rows = useMemo<CartRuleRow[]>(
    () =>
      rules.map((rule) => ({
        ...rule,
        window: `${f.date(rule.startsAt)} – ${f.date(rule.endsAt)}`,
        usage: `${rule.usage.consumed} / ${rule.usage.reserved} / ${rule.maxUses ?? '—'}`,
        usageData: rule.usage
      })),
    [rules, f]
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('name', {
          enableSorting: false,
          header: t('name'),
          size: 220,
          meta: { label: t('name') },
          cell: ({ getValue }) => (
            <span className="truncate font-medium">{getValue()}</span>
          )
        }),
        helper.accessor('kind', {
          enableSorting: false,
          header: t('kind'),
          size: 160,
          meta: {
            label: t('kind'),
            format: (v) => tKinds(v as CartRuleKind),
            export: { value: (row: CartRuleRow) => tKinds(row.kind) },
            filter: {
              variant: 'select',
              options: CART_RULE_KINDS.map((kind) => ({
                value: kind,
                label: tKinds(kind)
              }))
            }
          },
          cell: ({ getValue }) => <span>{tKinds(getValue())}</span>
        }),
        helper.accessor('code', {
          enableSorting: false,
          header: t('code'),
          size: 120,
          meta: {
            label: t('code'),
            export: { value: (row: CartRuleRow) => row.code ?? t('automatic') }
          },
          cell: ({ getValue }) => {
            const code = getValue()
            return code ? (
              <span className="font-mono text-xs font-medium">{code}</span>
            ) : (
              <span className="text-muted-foreground">{t('automatic')}</span>
            )
          }
        }),
        helper.accessor('status', {
          enableSorting: false,
          header: t('status'),
          size: 120,
          meta: {
            label: t('status'),
            format: (v) => tStatuses(v as CartRuleStatus),
            export: { value: (row: CartRuleRow) => tStatuses(row.status) },
            filter: {
              variant: 'select',
              options: CART_RULE_STATUSES.map((status) => ({
                value: status,
                label: tStatuses(status),
                dotClassName: cartRuleStatusClass[status].split(' ')[0]
              }))
            }
          },
          cell: ({ getValue }) => <CartRuleStatusChip status={getValue()} />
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
          size: 200,
          meta: { label: t('window') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">{getValue()}</span>
          )
        }),
        helper.accessor('usage', {
          enableSorting: false,
          header: t('usage'),
          size: 120,
          meta: { label: t('usage') },
          cell: ({ getValue }) => (
            <span className="tabular" title={t('usageHint')}>
              {getValue()}
            </span>
          )
        })
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, tStatuses, tKinds]
  )

  const rowActions = (row: CartRuleRow): DataTableAction[] => [
    {
      id: 'edit',
      label: t('edit'),
      icon: Pencil,
      primary: true,
      onSelect: () => onEdit(toRule(row))
    }
  ]

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey="admin-cart-rules"
      exportFileName={t('exportFileName')}
      isLoading={isLoading}
      server={server}
      searchPlaceholder={t('search')}
      rowActions={rowActions}
      detailLabel={(row) => `${t('overline')} ${row.name}`}
      emptyState={
        <div className="text-muted-foreground flex flex-col items-center gap-2 p-8 text-center text-sm">
          <TicketPercent className="size-6" />
          {t('empty')}
        </div>
      }
      renderMobileItem={(row) => (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.name}</div>
            <div className="text-muted-foreground truncate text-xs">
              {[tKinds(row.kind), row.code ?? t('automatic')].join(' · ')}
            </div>
            <div className="text-muted-foreground truncate text-xs tabular">
              {[row.window, row.usage, row.campaignName]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
          <CartRuleStatusChip status={row.status} />
        </div>
      )}
      renderDetail={(row, ctx) => (
        <CartRuleDetailPanel
          rule={toRule(row)}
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
