'use client'

import { ModelComparison } from '@/components/specs/model-comparison'
import { ModelSupplierSpecs } from '@/components/specs/model-supplier-specs'
import { useMemo } from 'react'
import {
  Boxes,
  GalleryHorizontalEnd,
  ImageOff,
  Pencil,
  Shapes,
  Trash2
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ModelPricesDto } from '@/api/model'
import type {
  Category,
  ProductModel,
  ProductModelStatus
} from '@/lib/api-types'
import {
  modelCountsFromSummary,
  type ProductSummaryRow
} from '@/lib/kpi/metrics'
import { FavoritesCount } from '@/components/favorites/favorites-count'
import {
  favoritesOf,
  hasFavoritesData,
  type WithFavorites
} from '@/lib/favorites-indicator'
import { useFormatters } from '@/lib/use-formatters'
import { useRouter } from '@/lib/i18n/navigation'
import { Thumb } from '@/components/ui/thumb'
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
  DetailField,
  DetailFooter,
  DetailHeader,
  DetailList,
  DetailListItem,
  DetailPanel,
  DetailSection,
  DetailStamp,
  DetailStats,
  DetailTotal,
  IconAction
} from '@/components/data-table/detail-panel'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'
import {
  ModelPriceLines,
  priceRangeLabel,
  priceRangeOf
} from '@/components/models/model-prices'

export type ModelRow = ProductModel &
  WithFavorites & {
    /** Total de favoritos (logadas + anônimas); 0 sem o indicador. */
    favoritesTotal: number
    modelName: string
    categoryName: string
    price: number
    /** Menor preço de venda das peças (faixa); 0 quando o modelo não tem peça. */
    rangeMin: number
    priceDetail?: ModelPricesDto
    productCount: number
    inStockCount: number
    assignedCount: number
    soldCount: number
    stockValue: number
  }

type ModelsTableProps = {
  models: (ProductModel & WithFavorites)[]
  categories: Category[]
  summary: ProductSummaryRow[]
  /** Preços por modelo (só admin/assistente); sem isso a faixa e o detalhe não aparecem. */
  prices?: ModelPricesDto[]
  isLoading?: boolean
  emptyState?: React.ReactNode
  onEdit?: (model: ProductModel) => void
  onDelete?: (model: ProductModel) => void
  /** Catálogo público (só admin): publicação, destaque, ordem e galeria. */
  onCatalog?: (model: ProductModel) => void
}

const STATUS_STYLES: Record<
  ProductModelStatus,
  { badge: string; dot: string; tone: 'success' | 'warning' | 'neutral' }
> = {
  ACTIVE: {
    badge: 'bg-badge-5 text-badge-text-5',
    dot: 'bg-badge-text-5',
    tone: 'success'
  },
  USED: {
    badge: 'bg-badge-4 text-badge-text-4',
    dot: 'bg-badge-text-4',
    tone: 'warning'
  },
  ARCHIVED: {
    badge: 'bg-badge-6 text-badge-text-6',
    dot: 'bg-badge-text-6',
    tone: 'neutral'
  }
}

const STATUSES: ProductModelStatus[] = ['ACTIVE', 'USED', 'ARCHIVED']

const helper = createDataTableColumnHelper<ModelRow>()

function ModelThumb({
  model,
  className
}: {
  model: ModelRow
  className?: string
}) {
  return model.photoUrl?.value ? (
    <Thumb
      src={model.photoUrl.value}
      alt={model.modelName}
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

export function ModelsTable({
  models,
  categories,
  summary,
  prices,
  isLoading,
  emptyState,
  onEdit,
  onDelete,
  onCatalog
}: ModelsTableProps) {
  const t = useTranslations('ModelsTable')
  const tFav = useTranslations('Favorites')
  const f = useFormatters()
  const router = useRouter()

  const rows = useMemo<ModelRow[]>(() => {
    const categoryNames = new Map(
      categories.map((category) => [category.id, category.name.value])
    )
    const counts = modelCountsFromSummary(summary)
    const priceById = new Map((prices ?? []).map((p) => [p.modelId, p]))
    return models.map((model) => {
      const own = counts.get(model.id)
      const priceDetail = priceById.get(model.id)
      return {
        ...model,
        priceDetail,
        favoritesTotal: favoritesOf(model).total,
        rangeMin: priceDetail?.minPrice ?? 0,
        modelName: model.name.value,
        categoryName: categoryNames.get(model.categoryId) ?? '—',
        price: Number(model.suggestedPrice.value) || 0,
        productCount: own?.total ?? 0,
        inStockCount: own?.inStock ?? 0,
        assignedCount: own?.assigned ?? 0,
        soldCount: own?.sold ?? 0,
        stockValue: own?.stockCost ?? 0
      }
    })
  }, [models, categories, summary, prices])

  // A API só manda o indicador ao admin: sem ele a coluna nem aparece.
  const showFavorites = useMemo(() => hasFavoritesData(models), [models])

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: Shapes,
          records: rows.map((row) => ({
            id: row.id,
            label: row.modelName,
            description: row.categoryName
          }))
        }
      : null
  )

  const statusLabel = (status: ProductModelStatus) => t(`statuses.${status}`)

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('modelName', {
          header: t('name'),
          size: 280,
          meta: { label: t('name') },
          cell: ({ row }) => (
            <span className="flex items-center gap-2.5">
              <ModelThumb model={row.original} className="size-8" />
              <span className="truncate font-medium">
                {row.original.modelName}
              </span>
            </span>
          )
        }),
        helper.accessor('categoryName', {
          header: t('category'),
          size: 170,
          meta: {
            label: t('category'),
            filter: { variant: 'select' }
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">{getValue()}</span>
          )
        }),
        helper.accessor('price', {
          header: t('suggestedPrice'),
          size: 150,
          meta: {
            label: t('suggestedPrice'),
            align: 'end',
            export: { format: 'currency' },
            filter: { variant: 'range', format: f.currencyCompact },
            format: f.currency
          },
          cell: ({ getValue }) => (
            <span className="font-medium">{f.currency(getValue())}</span>
          )
        }),
        ...(prices
          ? [
              helper.accessor('rangeMin', {
                id: 'priceRange',
                header: t('priceRange'),
                size: 170,
                meta: {
                  label: t('priceRange'),
                  align: 'end',
                  export: {
                    value: (row: ModelRow) =>
                      priceRangeLabel(priceRangeOf(row.priceDetail), f.currency)
                  }
                },
                cell: ({ row }) => (
                  <span className="text-muted-foreground">
                    {priceRangeLabel(
                      priceRangeOf(row.original.priceDetail),
                      f.currency
                    )}
                  </span>
                )
              })
            ]
          : []),
        ...(showFavorites
          ? [
              helper.accessor('favoritesTotal', {
                id: 'favorites',
                header: tFav('column'),
                size: 120,
                meta: {
                  label: tFav('column'),
                  align: 'end',
                  export: { format: 'integer' },
                  filter: { variant: 'range' },
                  footerSum: true,
                  format: (v) => f.number(v)
                },
                cell: ({ row }) => (
                  <FavoritesCount
                    source={row.original}
                    className="justify-end"
                  />
                )
              })
            ]
          : []),
        helper.accessor('inStockCount', {
          header: t('inStock'),
          size: 120,
          meta: {
            label: t('inStock'),
            align: 'end',
            export: { format: 'integer' },
            filter: { variant: 'range' },
            footerSum: true,
            format: (v) => f.number(v)
          }
        }),
        helper.accessor('productCount', {
          header: t('products'),
          size: 120,
          meta: {
            label: t('products'),
            align: 'end',
            export: { format: 'integer' },
            footerSum: true,
            format: (v) => f.number(v)
          },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">
              {f.number(getValue())}
            </span>
          )
        }),
        helper.accessor('stockValue', {
          header: t('stockValue'),
          size: 150,
          meta: {
            label: t('stockValue'),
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
        }),
        helper.accessor('status', {
          header: t('status'),
          size: 130,
          meta: {
            label: t('status'),
            format: (v) => statusLabel(v as ProductModelStatus),
            export: { value: (row: ModelRow) => statusLabel(row.status) },
            filter: {
              variant: 'select',
              options: STATUSES.map((status) => ({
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
        })
      ]),
    [t, tFav, f, prices, showFavorites]
  )

  const rowActions = (row: ModelRow): DataTableAction[] => [
    ...(onEdit
      ? [
          {
            id: 'edit',
            label: t('edit'),
            icon: Pencil,
            primary: true,
            onSelect: () => onEdit(row)
          }
        ]
      : []),
    ...(onCatalog
      ? [
          {
            id: 'catalog',
            label: t('catalog'),
            icon: GalleryHorizontalEnd,
            onSelect: () => onCatalog(row)
          }
        ]
      : []),
    {
      id: 'products',
      label: t('viewProducts'),
      icon: Boxes,
      onSelect: () => router.push('/home/products')
    },
    ...(onDelete
      ? [
          {
            id: 'delete',
            label: t('delete'),
            icon: Trash2,
            destructive: true,
            separator: true,
            disabled: row.status === 'ARCHIVED' || row.status === 'USED',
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
      storageKey="admin-models"
      exportFileName={t('exportFileName')}
      isLoading={isLoading}
      emptyState={emptyState}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'modelName', desc: false }]}
      initialColumnVisibility={{ stockValue: false }}
      rowActions={rowActions}
      detailLabel={(row) => row.modelName}
      views={[
        { id: 'all', label: t('views.all') },
        ...STATUSES.map((status) => ({
          id: status,
          label: statusLabel(status),
          filter: (row: ModelRow) => row.status === status
        }))
      ]}
      renderGallery={(row) => (
        <div className="flex h-full flex-col">
          <div className="relative">
            {row.photoUrl?.value ? (
              <Thumb
                src={row.photoUrl.value}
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
            <div className="text-muted-foreground truncate text-xs">
              {row.categoryName} ·{' '}
              {t('inStockCount', { count: row.inStockCount })}
            </div>
            <div className="mt-1 text-base font-bold tabular">
              {f.currency(row.price)}
            </div>
          </div>
        </div>
      )}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <ModelThumb model={row} className="size-11" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.modelName}</div>
            <div className="text-muted-foreground truncate text-xs">
              {row.categoryName} ·{' '}
              {t('inStockCount', { count: row.inStockCount })}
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
            title={row.modelName}
            subtitle={row.categoryName}
            onClose={ctx.close}
            onNext={ctx.next}
            onPrevious={ctx.previous}
            actions={
              <>
                {onCatalog && (
                  <IconAction
                    label={t('catalog')}
                    onClick={() => onCatalog(row)}
                  >
                    <GalleryHorizontalEnd />
                  </IconAction>
                )}
                {onEdit && (
                  <IconAction label={t('edit')} onClick={() => onEdit(row)}>
                    <Pencil />
                  </IconAction>
                )}
              </>
            }
          />
          <DetailStats
            items={[
              { label: t('products'), value: f.number(row.productCount) },
              { label: t('inStock'), value: f.number(row.inStockCount) },
              { label: t('assigned'), value: f.number(row.assignedCount) },
              { label: t('sold'), value: f.number(row.soldCount) }
            ]}
          />
          <DetailDivider />
          <DetailBody>
            {row.photoUrl?.value ? (
              <Thumb
                src={row.photoUrl.value}
                alt={row.modelName}
                className="bg-muted mb-3 h-44 w-full rounded-lg"
              />
            ) : (
              <div className="bg-muted text-muted-foreground mb-3 flex h-24 w-full flex-col items-center justify-center gap-1 rounded-lg text-xs">
                <ImageOff className="size-5" />
                {t('noPhoto')}
              </div>
            )}
            <DetailSection title={t('details')}>
              <DetailField label={t('category')} value={row.categoryName} />
              <DetailField
                label={t('suggestedPrice')}
                value={f.currency(row.price)}
              />
              <DetailField
                label={t('stockValue')}
                value={f.currency(row.stockValue)}
              />
              {showFavorites && (
                <DetailField
                  label={tFav('column')}
                  value={tFav('detailValue', { ...favoritesOf(row) })}
                />
              )}
              {row.description?.value && (
                <DetailField
                  label={t('description')}
                  value={row.description.value}
                />
              )}
            </DetailSection>
            {row.priceDetail && (
              <DetailSection
                title={t('prices')}
                aside={<span>{t('qty')}</span>}
              >
                <ModelPriceLines data={row.priceDetail} />
              </DetailSection>
            )}
            <DetailSection
              title={t('piecesByStatus')}
              aside={<span>{t('qty')}</span>}
            >
              {row.productCount === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">
                  {t('noProducts')}
                </p>
              ) : (
                <DetailList>
                  <DetailListItem
                    title={t('inStock')}
                    subtitle={t('inStockHint')}
                    value={f.number(row.inStockCount)}
                  />
                  <DetailListItem
                    title={t('assigned')}
                    subtitle={t('assignedHint')}
                    value={f.number(row.assignedCount)}
                  />
                  <DetailListItem
                    title={t('sold')}
                    value={f.number(row.soldCount)}
                  />
                </DetailList>
              )}
            </DetailSection>
            <ModelSupplierSpecs modelId={row.id} modelName={row.modelName} />
            <ModelComparison modelId={row.id} />
          </DetailBody>
          <DetailDivider />
          <DetailFooter>
            <DetailStamp
              tone={STATUS_STYLES[row.status]?.tone ?? 'neutral'}
              label={statusLabel(row.status)}
            />
            <DetailTotal
              label={t('suggestedPrice')}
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
