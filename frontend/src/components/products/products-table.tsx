'use client'

import { tagOf } from '@/lib/serial'
import { useCallback, useMemo, useState } from 'react'
import {
  Gem,
  ImageOff,
  PackageOpen,
  Pencil,
  ShieldAlert,
  ShoppingBag
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type {
  Category,
  Product,
  ProductModel,
  ProductStatus
} from '@/lib/api-types'
import type { BatchSummary } from '@/hooks/use-batches'
import { useProductHolders, useProductsPage } from '@/hooks/use-products'
import { toProductsPageParams } from '@/components/products/products-query'
import { useFormatters } from '@/lib/use-formatters'
import { useRouter } from '@/lib/i18n/navigation'
import { Thumb } from '@/components/ui/thumb'
import { cn } from '@/lib/utils'
import {
  type DataTableAction,
  type DataTableServerQuery,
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
  DetailRow,
  DetailSection,
  DetailStamp,
  DetailStats,
  DetailTotal,
  IconAction
} from '@/components/data-table/detail-panel'
import { PRODUCT_STATUSES } from '@/lib/quality'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'

/** Quem está com a peça segundo o último romaneio/transferência. */
export type ProductHolder = { name: string; since: string }

export type ProductRow = Product & {
  serial: string
  tag: string
  modelName: string
  categoryName: string
  photoUrl: string | null
  cost: number
  price: number
  margin: number
  arrivalDate: string | null
  supplierName: string
  holderName: string
  holderSince: string | null
}

type ProductsTableProps = {
  variant: 'admin' | 'reseller'
  productModels: ProductModel[]
  categories: Category[]
  suppliers?: { id: string; name: string }[]
  batches?: BatchSummary[]
  isLoading?: boolean
  emptyState?: React.ReactNode
  onEdit?: (product: Product) => void
  onSell?: (product: Product) => void
  /** Abre uma ocorrência de qualidade (só peça em estoque; quem tem permissão). */
  onReportProblem?: (product: Product) => void
}

const STATUS_STYLES: Record<
  ProductStatus,
  { badge: string; dot: string; tone: 'success' | 'info' | 'neutral' }
> = {
  IN_STOCK: {
    badge: 'bg-badge-5 text-badge-text-5',
    dot: 'bg-badge-text-5',
    tone: 'success'
  },
  ASSIGNED: {
    badge: 'bg-badge-3 text-badge-text-3',
    dot: 'bg-badge-text-3',
    tone: 'info'
  },
  SOLD: {
    badge: 'bg-badge-4 text-badge-text-4',
    dot: 'bg-badge-text-4',
    tone: 'neutral'
  },
  // Estados de qualidade (a tela de Qualidade cuida do fluxo).
  QUARANTINE: {
    badge: 'bg-badge-3 text-badge-text-3',
    dot: 'bg-badge-text-3',
    tone: 'info'
  },
  AT_SUPPLIER: {
    badge: 'bg-badge-2 text-badge-text-2',
    dot: 'bg-badge-text-2',
    tone: 'info'
  },
  LOST: {
    badge: 'bg-badge-6 text-badge-text-6',
    dot: 'bg-badge-text-6',
    tone: 'neutral'
  }
}

const EMPTY: never[] = []
const EMPTY_IDS: string[] = []

const ADMIN_STATUSES: ProductStatus[] = [...PRODUCT_STATUSES]
// A revendedora só tem peças dela (com ela ou vendidas): sem os estados de qualidade.
const RESELLER_STATUSES: ProductStatus[] = ['IN_STOCK', 'ASSIGNED', 'SOLD']

const helper = createDataTableColumnHelper<ProductRow>()

function ProductThumb({
  row,
  className
}: {
  row: ProductRow
  className?: string
}) {
  return row.photoUrl ? (
    <Thumb
      src={row.photoUrl}
      alt={row.modelName}
      className={cn('shrink-0 rounded-md', className)}
    />
  ) : (
    <span
      className={cn(
        'bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-md',
        className
      )}
    >
      <ImageOff className="size-4" />
    </span>
  )
}

export function ProductsTable({
  variant,
  productModels,
  categories,
  suppliers,
  batches,
  isLoading,
  emptyState,
  onEdit,
  onSell,
  onReportProblem
}: ProductsTableProps) {
  const t = useTranslations('ProductsTable')
  const f = useFormatters()
  const router = useRouter()
  const isAdmin = variant === 'admin'
  const statuses = isAdmin ? ADMIN_STATUSES : RESELLER_STATUSES

  const statusLabel = (status: ProductStatus) => t(`statuses.${status}`)

  // Página, busca, filtros, ordenação e abas vêm do banco (modo servidor).
  const [query, setQuery] = useState<DataTableServerQuery>()
  const onQueryChange = useCallback(
    (next: DataTableServerQuery) => setQuery(next),
    []
  )
  const params = useMemo(
    () => (query ? toProductsPageParams(query) : { page: 1, limit: 50 }),
    [query]
  )
  const {
    data: page,
    isLoading: isLoadingPage,
    isFetching
  } = useProductsPage(params, !!query)
  const products = page?.items ?? EMPTY
  // Quem está com as peças que aparecem na página (só admin; peça em estoque
  // central não tem titular).
  const holderIds = useMemo(
    () =>
      isAdmin
        ? products
            .filter((p) => p.status === 'ASSIGNED' || p.status === 'SOLD')
            .map((p) => p.id)
        : EMPTY_IDS,
    [products, isAdmin]
  )
  const { data: holderRows } = useProductHolders(holderIds, isAdmin)
  const holders = useMemo(
    () =>
      new Map<string, ProductHolder>(
        (holderRows ?? []).map((h) => [
          h.productId,
          { name: h.name, since: h.since }
        ])
      ),
    [holderRows]
  )
  const server = useMemo(() => {
    // Sem página ainda, o modo servidor segue ativo: é ele que dispara a 1ª consulta.
    const counts = (page?.statusCounts ?? {}) as Record<string, number>
    const cost = Number(page?.totals.unitCost) || 0
    const price = Number(page?.totals.salePrice) || 0
    return {
      total: page?.total ?? 0,
      fetching: isFetching,
      onQueryChange,
      viewCounts: {
        all: statuses.reduce((sum, status) => sum + (counts[status] ?? 0), 0),
        ...Object.fromEntries(statuses.map((s) => [s, counts[s] ?? 0]))
      },
      totals: { cost, price, margin: price - cost }
    }
  }, [page, isFetching, onQueryChange, statuses])

  const modelOptions = useMemo(
    () =>
      productModels
        .map((m) => ({ label: m.name.value, value: m.id }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [productModels]
  )
  const categoryOptions = useMemo(
    () =>
      categories
        .map((c) => ({ label: c.name.value, value: c.id }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [categories]
  )
  const supplierOptions = useMemo(
    () =>
      (suppliers ?? [])
        .map((s) => ({ label: s.name, value: s.id }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [suppliers]
  )

  const rows = useMemo<ProductRow[]>(() => {
    const modelsById = new Map(productModels.map((m) => [m.id, m]))
    const categoryNames = new Map(categories.map((c) => [c.id, c.name.value]))
    const batchesById = new Map((batches ?? []).map((b) => [b.id, b]))
    return products.map((product) => {
      const model = modelsById.get(product.modelId)
      const batch = batchesById.get(product.batchId)
      const holder = holders.get(product.id)
      // A API não manda o custo para a revendedora.
      const cost = Number(product.unitCost?.value) || 0
      const price = Number(product.salePrice.value) || 0
      let holderName: string
      if (!isAdmin) {
        holderName =
          product.status === 'SOLD' ? t('holder.sold') : t('holder.you')
      } else if (product.status === 'IN_STOCK') {
        holderName = t('holder.stock')
      } else if (product.status === 'QUARANTINE') {
        holderName = t('holder.quarantine')
      } else if (product.status === 'AT_SUPPLIER') {
        holderName = t('holder.atSupplier')
      } else if (product.status === 'LOST') {
        holderName = t('holder.lost')
      } else if (product.status === 'SOLD') {
        holderName = holder
          ? t('holder.soldBy', { name: holder.name })
          : t('holder.sold')
      } else {
        holderName = holder?.name ?? t('holder.reseller')
      }
      return {
        ...product,
        serial: product.serialNumber.value,
        tag: tagOf(product.serialNumber.value),
        modelName: model?.name.value ?? '—',
        categoryName: model
          ? (categoryNames.get(model.categoryId) ?? '—')
          : '—',
        photoUrl: model?.photoUrl?.value || null,
        cost,
        price,
        margin: price - cost,
        arrivalDate: batch?.arrivalDate ?? null,
        supplierName: batch?.supplierName ?? '—',
        holderName,
        holderSince:
          product.status === 'ASSIGNED' || product.status === 'SOLD'
            ? (holder?.since ?? null)
            : null
      }
    })
  }, [products, productModels, categories, batches, holders, isAdmin, t])

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: Gem,
          records: rows.map((row) => ({
            id: row.id,
            label: row.tag,
            description: `${row.modelName} · ${statusLabel(row.status)}`
          }))
        }
      : null
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('tag', {
          header: t('tag'),
          size: 170,
          meta: { label: t('tag') },
          cell: ({ getValue }) => (
            <span className="font-medium tabular">{getValue()}</span>
          )
        }),
        ...(isAdmin
          ? [
              helper.accessor('serial', {
                header: t('serialNumber'),
                size: 230,
                meta: { label: t('serialNumber') },
                cell: ({ getValue }) => (
                  <span className="text-muted-foreground tabular">
                    {getValue()}
                  </span>
                )
              })
            ]
          : []),
        helper.accessor('modelName', {
          header: t('model'),
          size: 240,
          meta: {
            label: t('model'),
            filter: { variant: 'select', options: modelOptions }
          },
          cell: ({ row }) => (
            <span className="flex items-center gap-2.5">
              <ProductThumb row={row.original} className="size-8" />
              <span className="truncate">{row.original.modelName}</span>
            </span>
          )
        }),
        helper.accessor('categoryName', {
          header: t('category'),
          size: 150,
          enableSorting: false,
          meta: {
            label: t('category'),
            filter: { variant: 'select', options: categoryOptions }
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">{getValue()}</span>
          )
        }),
        helper.accessor('status', {
          header: t('status'),
          size: 180,
          meta: {
            label: t('status'),
            format: (v) => statusLabel(v as ProductStatus),
            export: { value: (row: ProductRow) => statusLabel(row.status) },
            filter: {
              variant: 'select',
              options: statuses.map((status) => ({
                label: statusLabel(status),
                value: status,
                dotClassName: STATUS_STYLES[status].dot
              }))
            }
          },
          cell: ({ getValue }) => {
            const status = getValue()
            return (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-medium',
                  STATUS_STYLES[status]?.badge
                )}
              >
                {statusLabel(status)}
              </span>
            )
          }
        }),
        ...(isAdmin
          ? [
              helper.accessor('holderName', {
                header: t('holderLabel'),
                size: 190,
                enableSorting: false,
                meta: { label: t('holderLabel') },
                cell: ({ getValue }) => (
                  <span className="text-muted-foreground truncate">
                    {getValue()}
                  </span>
                )
              }),
              helper.accessor('supplierName', {
                header: t('supplier'),
                size: 180,
                enableSorting: false,
                meta: {
                  label: t('supplier'),
                  filter: { variant: 'select', options: supplierOptions }
                },
                cell: ({ getValue }) => (
                  <span className="text-muted-foreground truncate">
                    {getValue()}
                  </span>
                )
              }),
              helper.accessor('arrivalDate', {
                header: t('arrivalDate'),
                size: 140,
                sortFn: 'datetime',
                sortUndefined: 'last',
                meta: {
                  label: t('arrivalDate'),
                  export: { format: 'date' },
                  filter: { variant: 'date' },
                  format: (v) => f.date(v as string)
                },
                cell: ({ getValue }) => (
                  <span className="text-muted-foreground">
                    {f.date(getValue())}
                  </span>
                )
              })
            ]
          : []),
        ...(isAdmin
          ? [
              helper.accessor('cost', {
                header: t('unitCost'),
                size: 140,
                meta: {
                  label: t('unitCost'),
                  align: 'end',
                  export: { format: 'currency' },
                  footerSum: true,
                  format: f.currency
                },
                cell: ({ getValue }) => (
                  <span className="text-muted-foreground">
                    {f.currency(getValue())}
                  </span>
                )
              })
            ]
          : []),
        helper.accessor('price', {
          header: t('salePrice'),
          size: 150,
          meta: {
            label: t('salePrice'),
            align: 'end',
            export: { format: 'currency' },
            filter: { variant: 'range', format: f.currencyCompact },
            footerSum: true,
            format: f.currency
          },
          cell: ({ getValue }) => (
            <span className="font-medium">{f.currency(getValue())}</span>
          )
        }),
        ...(isAdmin
          ? [
              helper.accessor('margin', {
                header: t('margin'),
                size: 140,
                enableSorting: false,
                meta: {
                  label: t('margin'),
                  align: 'end',
                  export: { format: 'currency' },
                  footerSum: true,
                  format: f.currency
                },
                cell: ({ getValue }) => (
                  <span className="text-muted-foreground">
                    {f.currency(getValue())}
                  </span>
                )
              })
            ]
          : [])
      ]),
    [t, f, isAdmin, statuses, modelOptions, categoryOptions, supplierOptions]
  )

  const rowActions = (row: ProductRow): DataTableAction[] => [
    ...(onSell
      ? [
          {
            id: 'sell',
            label: t('sell'),
            icon: ShoppingBag,
            primary: true,
            disabled: row.status !== 'ASSIGNED',
            onSelect: () => onSell(row)
          }
        ]
      : []),
    ...(onEdit
      ? [
          {
            id: 'edit',
            label: t('edit'),
            icon: Pencil,
            primary: true,
            disabled: row.status === 'SOLD',
            onSelect: () => onEdit(row)
          }
        ]
      : []),
    ...(onReportProblem
      ? [
          {
            id: 'report-problem',
            label: t('reportProblem'),
            icon: ShieldAlert,
            disabled: row.status !== 'IN_STOCK',
            onSelect: () => onReportProblem(row)
          }
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: 'batch',
            label: t('viewBatch'),
            icon: PackageOpen,
            onSelect: () => router.push('/home/batches')
          }
        ]
      : [])
  ]

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey={isAdmin ? 'admin-products' : 'reseller-inventory'}
      exportFileName={t(isAdmin ? 'exportFileName' : 'exportFileNameReseller')}
      isLoading={isLoading || isLoadingPage || !query}
      server={server}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: isAdmin ? 'arrivalDate' : 'tag', desc: isAdmin }]}
      initialColumnVisibility={{
        categoryName: false,
        margin: false,
        ...(isAdmin ? { supplierName: false } : {})
      }}
      rowActions={rowActions}
      detailLabel={(row) => row.tag}
      views={[
        { id: 'all', label: t('views.all') },
        ...statuses.map((status) => ({
          id: status,
          label: statusLabel(status),
          filter: (row: ProductRow) => row.status === status
        }))
      ]}
      renderGallery={(row) => (
        <div className="flex h-full flex-col">
          <div className="relative">
            {row.photoUrl ? (
              <Thumb
                src={row.photoUrl}
                alt={row.modelName}
                className="aspect-square w-full"
              />
            ) : (
              <span className="bg-muted text-muted-foreground flex aspect-square w-full items-center justify-center">
                <ImageOff className="size-8" />
              </span>
            )}
            <span
              className={cn(
                'absolute top-2 left-2 rounded-full px-2 py-0.5 text-xs font-medium shadow-sm',
                STATUS_STYLES[row.status]?.badge
              )}
            >
              {statusLabel(row.status)}
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 p-3">
            <div className="truncate text-sm font-semibold">
              {row.modelName}
            </div>
            <div className="text-muted-foreground truncate text-xs tabular">
              {row.tag}
            </div>
            <div className="mt-1 text-base font-bold tabular">
              {f.currency(row.price)}
            </div>
          </div>
        </div>
      )}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <ProductThumb row={row} className="size-11" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.modelName}</div>
            <div className="text-muted-foreground truncate text-xs tabular">
              {row.tag}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="text-sm font-semibold tabular">
              {f.currency(row.price)}
            </span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium',
                STATUS_STYLES[row.status]?.badge
              )}
            >
              {statusLabel(row.status)}
            </span>
          </div>
        </div>
      )}
      renderDetail={(row, ctx) => (
        <DetailPanel>
          <DetailHeader
            overline={t('overline')}
            title={<span className="tabular">{row.tag}</span>}
            subtitle={
              isAdmin
                ? `${row.modelName} · ${t('serialNumber')} ${row.serial}`
                : row.modelName
            }
            onClose={ctx.close}
            onNext={ctx.next}
            onPrevious={ctx.previous}
            actions={
              onEdit &&
              row.status !== 'SOLD' && (
                <IconAction label={t('edit')} onClick={() => onEdit(row)}>
                  <Pencil />
                </IconAction>
              )
            }
          />
          <DetailStats
            items={[
              { label: t('category'), value: row.categoryName },
              ...(isAdmin
                ? [
                    { label: t('unitCost'), value: f.currency(row.cost) },
                    { label: t('margin'), value: f.currency(row.margin) }
                  ]
                : [{ label: t('holderLabel'), value: row.holderName }])
            ]}
          />
          <DetailDivider />
          <DetailBody>
            <div className="flex items-center gap-3 pb-2">
              <ProductThumb row={row} className="size-16" />
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">
                  {row.modelName}
                </div>
                <div className="text-muted-foreground truncate text-xs">
                  {row.categoryName}
                </div>
              </div>
            </div>
            <DetailSection title={t('custody')}>
              <DetailField label={t('holderLabel')} value={row.holderName} />
              {row.holderSince && (
                <DetailField
                  label={t('holderSince')}
                  value={f.date(row.holderSince)}
                />
              )}
            </DetailSection>
            {isAdmin && (
              <DetailSection title={t('origin')}>
                <DetailField label={t('supplier')} value={row.supplierName} />
                <DetailField
                  label={t('arrivalDate')}
                  value={f.date(row.arrivalDate)}
                />
              </DetailSection>
            )}
          </DetailBody>
          <DetailDivider />
          <DetailFooter>
            <DetailStamp
              tone={STATUS_STYLES[row.status]?.tone ?? 'neutral'}
              label={statusLabel(row.status)}
              description={row.holderName}
            />
            {isAdmin && (
              <>
                <DetailRow label={t('unitCost')} value={f.currency(row.cost)} />
                <DetailRow
                  label={t('margin')}
                  value={f.currency(row.margin)}
                  tone={row.margin >= 0 ? 'positive' : 'negative'}
                />
              </>
            )}
            <DetailTotal
              label={t('salePrice')}
              currency="R$"
              value={f.amount(row.price)}
            />
            <DetailActions actions={rowActions(row)} />
          </DetailFooter>
        </DetailPanel>
      )}
    />
  )
}
