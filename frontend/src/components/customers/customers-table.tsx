'use client'

import { CpfMask } from '@/components/cpf-mask'
import { useMemo } from 'react'
import { MessageCircle, Pencil, Phone, ShoppingBag, Users } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  type GetAllCustomersResponse,
  useCustomersPage
} from '@/hooks/use-customers'
import type { CustomerPageResponseDto } from '@/api/model'
import { useServerPage } from '@/hooks/use-server-page'
import { toCustomersPageParams } from '@/lib/page-params'
import { type GetAllSalesResponse, useSalesPage } from '@/hooks/use-sales'
import {
  formatBrPhone,
  phoneTelHref,
  phoneWhatsappHref
} from '@/lib/format-phone'
import { cn } from '@/lib/utils'
import { customerOrigin } from '@/lib/customer-status'
import { CustomerStatusChip } from '@/components/customers/customer-status-chip'
import { useAuthStore } from '@/stores/use-auth-store'
import { useFormatters } from '@/lib/use-formatters'
import { useRouter } from '@/lib/i18n/navigation'
import {
  type DataTableAction,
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
  DetailList,
  DetailListItem,
  DetailPanel,
  DetailSection,
  DetailStats,
  DetailTotal,
  IconAction
} from '@/components/data-table/detail-panel'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'

type Customer = GetAllCustomersResponse[number]
type CustomerPageItem = CustomerPageResponseDto['items'][number]
type Sale = GetAllSalesResponse[number]

export type CustomerRow = Omit<CustomerPageItem, 'totalSpent'> & {
  nameLabel: string
  phoneLabel: string
  totalSpent: number
}

type CustomersTableProps = {
  isLoading?: boolean
  emptyState?: React.ReactNode
  onEdit?: (customer: Customer) => void
  /**
   * Visão da administração (leitura): sem "nova venda" (venda é da revendedora)
   * e sem editar (a edição exige a cliente na própria carteira).
   */
  readOnly?: boolean
  /** Chave para lembrar colunas/larguras (padrão: a da revendedora). */
  storageKey?: string
}

const INITIAL_PAGE = { page: 1, limit: 50 }

const helper = createDataTableColumnHelper<CustomerRow>()

// Mesmo mapeamento de cores dos badges de status da tela de vendas
const statusBadgeClass: Record<Sale['status'], string> = {
  INSTALLMENTS_OVERDUE: 'bg-badge-3 text-badge-text-3',
  CANCELLED: 'bg-badge-6 text-badge-text-6',
  INSTALLMENTS_PAID: 'bg-badge-4 text-badge-text-4',
  PENDING: 'bg-badge-5 text-badge-text-5',
  INSTALLMENTS_PENDING: 'bg-badge-5 text-badge-text-5',
  CONFIRMED: 'bg-badge-2 text-badge-text-2'
}

const HISTORY_PARAMS = (customerId: string) => ({
  customerId: [customerId],
  limit: 20,
  sort: 'saleDate:desc'
})

/** Últimas compras do cliente, buscadas só quando o painel de detalhe abre. */
function CustomerPurchaseHistory({ customerId }: { customerId: string }) {
  const t = useTranslations('CustomersTable')
  const tConfirmation = useTranslations('SaleConfirmation')
  const f = useFormatters()
  const { data, isLoading } = useSalesPage(HISTORY_PARAMS(customerId))
  const sales = data?.items ?? []

  if (isLoading) {
    return <p className="text-muted-foreground py-6 text-center text-sm">…</p>
  }
  if (sales.length === 0) {
    return (
      <p className="text-muted-foreground py-6 text-center text-sm">
        {t('noPurchases')}
      </p>
    )
  }
  return (
    <DetailList>
      {sales.map((sale) => (
        <DetailListItem
          key={sale.id}
          title={f.date(sale.saleDate)}
          subtitle={
            <>
              <span>
                {tConfirmation(`paymentMethods.${sale.paymentMethod}`)}
              </span>
              <span
                className={cn(
                  'rounded-full px-1.5 py-px text-[10px] font-medium',
                  statusBadgeClass[sale.status]
                )}
              >
                {tConfirmation(`statuses.${sale.status}`)}
              </span>
            </>
          }
          quantity={sale.products.length}
          value={f.currency(sale.totalAmount)}
        />
      ))}
    </DetailList>
  )
}

export function CustomersTable({
  isLoading,
  emptyState,
  onEdit,
  readOnly = false,
  storageKey = 'reseller-customers'
}: CustomersTableProps) {
  const t = useTranslations('CustomersTable')
  const tConfirmation = useTranslations('SaleConfirmation')
  const f = useFormatters()
  const router = useRouter()
  // E-mail, CPF mascarado e situação só chegam para a administração; para a
  // revendedora a tabela segue como era.
  const role = useAuthStore((state) => state.user?.role)
  const showSite = role === 'ADMIN' || role === 'ASSISTANT'

  const {
    items: customers,
    server,
    isLoading: isLoadingPage
  } = useServerPage({
    translate: toCustomersPageParams,
    initial: INITIAL_PAGE,
    usePage: useCustomersPage
  })

  const rows = useMemo<CustomerRow[]>(
    () =>
      customers.map((customer) => ({
        ...customer,
        nameLabel: customer.name.value,
        phoneLabel: formatBrPhone(customer.phone.value),
        totalSpent: Number(customer.totalSpent) || 0
      })),
    [customers]
  )

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: Users,
          records: rows.map((row) => ({
            id: row.id,
            label: row.nameLabel,
            description: row.phoneLabel
          }))
        }
      : null
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('nameLabel', {
          id: 'name',
          header: t('name'),
          size: 260,
          meta: { label: t('name') },
          cell: ({ row }) => (
            <span className="flex items-center gap-2.5">
              <span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                {row.original.nameLabel.slice(0, 1).toUpperCase()}
              </span>
              <span className="truncate font-medium">
                {row.original.nameLabel}
              </span>
            </span>
          )
        }),
        helper.accessor('phoneLabel', {
          id: 'phone',
          header: t('phone'),
          size: 170,
          meta: { label: t('phone') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">{getValue()}</span>
          )
        }),
        helper.accessor('email', {
          id: 'email',
          enableSorting: false,
          header: t('email'),
          size: 220,
          meta: { label: t('email') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground truncate">
              {getValue() ?? '—'}
            </span>
          )
        }),
        helper.accessor('cpfMask', {
          id: 'cpfMask',
          enableSorting: false,
          header: t('cpf'),
          size: 150,
          meta: { label: t('cpf') },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground tabular">
              <CpfMask value={getValue()} />
            </span>
          )
        }),
        helper.accessor('status', {
          id: 'status',
          enableSorting: false,
          header: t('status'),
          size: 150,
          meta: {
            label: t('status'),
            format: (v) => (v ? t(`statuses.${v}`) : '—'),
            export: {
              value: (row: CustomerRow) =>
                row.status ? t(`statuses.${row.status}`) : ''
            }
          },
          cell: ({ getValue }) => {
            const status = getValue()
            return status ? <CustomerStatusChip status={status} /> : '—'
          }
        }),
        helper.accessor((row) => customerOrigin(row.status) ?? '', {
          id: 'origin',
          enableSorting: false,
          header: t('origin'),
          size: 170,
          meta: {
            label: t('origin'),
            format: (v) => (v ? t(`origins.${v as 'site' | 'manual'}`) : '—')
          },
          cell: ({ getValue }) => {
            const origin = getValue()
            return (
              <span className="text-muted-foreground">
                {origin ? t(`origins.${origin}`) : '—'}
              </span>
            )
          }
        }),
        helper.accessor('purchaseCount', {
          header: t('purchases'),
          size: 120,
          meta: {
            label: t('purchases'),
            align: 'end',
            export: { format: 'integer' },
            filter: { variant: 'range' },
            format: (v) => f.number(v)
          }
        }),
        helper.accessor('totalSpent', {
          header: t('totalSpent'),
          size: 160,
          meta: {
            label: t('totalSpent'),
            align: 'end',
            export: { format: 'currency' },
            filter: { variant: 'range', format: f.currencyCompact },
            format: f.currency
          },
          cell: ({ getValue }) => (
            <span className="font-medium tabular">
              {f.currency(getValue())}
            </span>
          )
        }),
        helper.accessor('lastPurchase', {
          header: t('lastPurchase'),
          size: 150,
          sortFn: 'datetime',
          sortUndefined: 'last',
          meta: {
            label: t('lastPurchase'),
            export: { format: 'date' },
            filter: { variant: 'date' },
            format: (v) => f.date(v as string)
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">{f.date(getValue())}</span>
          )
        })
      ]),
    [t, f]
  )

  const rowActions = (row: CustomerRow): DataTableAction[] => {
    const tel = phoneTelHref(row.phone.value)
    const wa = phoneWhatsappHref(row.phone.value)
    const saleAction: DataTableAction[] = readOnly
      ? []
      : [
          {
            id: 'sale',
            label: t('newSale'),
            icon: ShoppingBag,
            primary: true,
            onSelect: () =>
              router.push(`/my-space/sales/create?customerId=${row.id}`)
          }
        ]
    const editAction: DataTableAction[] =
      readOnly || !onEdit
        ? []
        : [
            {
              id: 'edit',
              label: t('edit'),
              icon: Pencil,
              onSelect: () => onEdit(row)
            }
          ]
    return [
      ...saleAction,
      {
        id: 'call',
        label: t('call'),
        icon: Phone,
        disabled: !tel,
        onSelect: () => tel && window.open(tel)
      },
      {
        id: 'whatsapp',
        label: t('whatsapp'),
        icon: MessageCircle,
        disabled: !wa,
        onSelect: () => wa && window.open(wa, '_blank', 'noreferrer')
      },
      ...editAction
    ]
  }

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey={storageKey}
      exportFileName={t('exportFileName')}
      isLoading={isLoading || isLoadingPage}
      server={server}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'name', desc: false }]}
      initialColumnVisibility={{
        email: showSite,
        cpfMask: showSite,
        status: showSite,
        origin: showSite
      }}
      rowActions={rowActions}
      detailLabel={(row) => row.nameLabel}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
            {row.nameLabel.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.nameLabel}</div>
            <div className="text-muted-foreground text-xs tabular">
              {row.phoneLabel}
            </div>
            {showSite && row.status && (
              <CustomerStatusChip
                status={row.status}
                className="mt-1 inline-block"
              />
            )}
          </div>
          <div className="text-right">
            <div className="text-sm font-semibold tabular">
              {f.currency(row.totalSpent)}
            </div>
            <div className="text-muted-foreground text-xs">
              {t('purchaseCount', { count: row.purchaseCount })}
            </div>
          </div>
        </div>
      )}
      renderDetail={(row, ctx) => (
        <DetailPanel>
          <DetailHeader
            overline={t('overline')}
            title={row.nameLabel}
            subtitle={row.phoneLabel}
            onClose={ctx.close}
            onNext={ctx.next}
            onPrevious={ctx.previous}
            actions={
              readOnly || !onEdit ? undefined : (
                <IconAction label={t('edit')} onClick={() => onEdit(row)}>
                  <Pencil />
                </IconAction>
              )
            }
          />
          <DetailStats
            items={[
              { label: t('purchases'), value: f.number(row.purchaseCount) },
              {
                label: t('averageTicket'),
                value: row.purchaseCount
                  ? f.currencyCompact(row.totalSpent / row.purchaseCount)
                  : '—'
              },
              {
                label: t('lastPurchase'),
                value: f.dateShort(row.lastPurchase)
              },
              { label: t('since'), value: f.relative(row.lastPurchase) }
            ]}
          />
          <DetailDivider />
          <DetailBody>
            <DetailSection title={t('contact')}>
              <DetailField label={t('phone')} value={row.phoneLabel} />
              {showSite && (
                <>
                  <DetailField label={t('email')} value={row.email ?? '—'} />
                  <DetailField
                    label={t('cpf')}
                    value={<CpfMask value={row.cpfMask} />}
                  />
                  <DetailField
                    label={t('status')}
                    value={
                      row.status ? (
                        <CustomerStatusChip status={row.status} />
                      ) : (
                        '—'
                      )
                    }
                  />
                  <DetailField
                    label={t('origin')}
                    value={
                      customerOrigin(row.status)
                        ? t(`origins.${customerOrigin(row.status)!}`)
                        : '—'
                    }
                  />
                </>
              )}
            </DetailSection>
            <DetailSection
              title={t('purchaseHistory')}
              aside={
                <>
                  <span>{t('items')}</span>
                  <span>{t('value')}</span>
                </>
              }
            >
              <CustomerPurchaseHistory customerId={row.id} />
            </DetailSection>
          </DetailBody>
          <DetailDivider />
          <DetailFooter>
            <DetailTotal
              label={t('totalSpent')}
              currency="R$"
              value={f.amount(row.totalSpent)}
            />
            <DetailActions actions={rowActions(row)} />
          </DetailFooter>
        </DetailPanel>
      )}
    />
  )
}
