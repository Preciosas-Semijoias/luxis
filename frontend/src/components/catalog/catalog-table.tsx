'use client'

import { useMemo } from 'react'
import {
  ExternalLink,
  GalleryHorizontalEnd,
  ImageOff,
  Star,
  TriangleAlert
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { Category, ProductModel } from '@/lib/api-types'
import { type CatalogHealth, type CatalogIssue } from '@/lib/catalog-health'
import {
  type PublicationState,
  publicationState,
  siteCatalogUrl
} from '@/lib/catalog-page'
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
import { Thumb as PhotoThumb } from '@/components/ui/thumb'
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
  DetailPanel,
  DetailSection,
  DetailStamp,
  IconAction
} from '@/components/data-table/detail-panel'
import { useRegisterCommandRecords } from '@/components/layout/command-menu'

export type CatalogRow = ProductModel &
  WithFavorites & {
    /** Total de favoritos (logadas + anônimas); 0 sem o indicador. */
    favoritesTotal: number
    modelName: string
    categoryName: string
    state: PublicationState
    featured: boolean
    order: number
    photoCount: number
    available: number
    issue?: CatalogIssue
    healthLabel: string
    thumbUrl?: string
  }

type CatalogTableProps = {
  models: (ProductModel & WithFavorites)[]
  categories: Category[]
  summary: ProductSummaryRow[]
  health: CatalogHealth
  isLoading?: boolean
  onEdit: (model: ProductModel) => void
  /** Referência de "agora" (injetável nos testes). */
  now?: Date
}

const STATE_STYLES: Record<
  PublicationState,
  { badge: string; tone: 'success' | 'warning' | 'neutral' }
> = {
  published: { badge: 'bg-badge-5 text-badge-text-5', tone: 'success' },
  scheduled: { badge: 'bg-badge-4 text-badge-text-4', tone: 'warning' },
  draft: { badge: 'bg-badge-6 text-badge-text-6', tone: 'neutral' }
}

const helper = createDataTableColumnHelper<CatalogRow>()

function Thumb({
  row,
  label,
  className
}: {
  row: CatalogRow
  label: string
  className?: string
}) {
  return row.thumbUrl ? (
    <PhotoThumb
      src={row.thumbUrl}
      alt=""
      className={cn('shrink-0 rounded-md', className)}
    />
  ) : (
    <span
      role="img"
      aria-label={label}
      className={cn(
        'bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-md',
        className
      )}
    >
      <ImageOff className="size-4" />
    </span>
  )
}

/** Tabela do catálogo (só ADMIN): estado de publicação, destaque, fotos e saúde. */
export function CatalogTable({
  models,
  categories,
  summary,
  health,
  isLoading,
  onEdit,
  now
}: CatalogTableProps) {
  const t = useTranslations('CatalogPage')
  const tFav = useTranslations('Favorites')
  const tHealth = useTranslations('CatalogAdmin.health')
  const f = useFormatters()

  const rows = useMemo<CatalogRow[]>(() => {
    const categoryNames = new Map(
      categories.map((category) => [category.id, category.name.value])
    )
    const counts = modelCountsFromSummary(summary)
    const issues = new Map(health.issues.map((issue) => [issue.modelId, issue]))
    return models.map((model) => {
      const own = counts.get(model.id)
      const issue = issues.get(model.id)
      return {
        ...model,
        modelName: model.name.value,
        categoryName: categoryNames.get(model.categoryId) ?? '—',
        state: publicationState(model, now),
        featured: model.isFeatured,
        favoritesTotal: favoritesOf(model).total,
        order: model.sortOrder,
        photoCount: model.images?.length ?? 0,
        available: (own?.inStock ?? 0) + (own?.assigned ?? 0),
        issue,
        healthLabel: issue
          ? [
              issue.noPhoto ? tHealth('noPhoto') : null,
              issue.noStock ? tHealth('noStock') : null
            ]
              .filter(Boolean)
              .join(' · ')
          : t('healthOk'),
        thumbUrl: model.images?.[0]?.url ?? model.photoUrl?.value
      }
    })
  }, [models, categories, summary, health, now, t, tHealth])

  const showFavorites = useMemo(() => hasFavoritesData(models), [models])

  useRegisterCommandRecords(
    rows.length
      ? {
          label: t('records'),
          icon: GalleryHorizontalEnd,
          records: rows.map((row) => ({
            id: row.id,
            label: row.modelName,
            description: row.categoryName
          }))
        }
      : null
  )

  const stateLabel = (state: PublicationState) => t(`states.${state}`)

  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('modelName', {
          header: t('name'),
          size: 280,
          meta: { label: t('name') },
          cell: ({ row }) => (
            <span className="flex items-center gap-2.5">
              <Thumb
                row={row.original}
                label={t('noPhoto')}
                className="size-8"
              />
              <span className="truncate font-medium">
                {row.original.modelName}
              </span>
            </span>
          )
        }),
        helper.accessor('categoryName', {
          header: t('category'),
          size: 170,
          meta: { label: t('category'), filter: { variant: 'select' } },
          cell: ({ getValue }) => (
            <span className="text-muted-foreground">{getValue()}</span>
          )
        }),
        helper.accessor('state', {
          header: t('publication'),
          size: 140,
          meta: {
            label: t('publication'),
            format: (v) => stateLabel(v as PublicationState),
            export: { value: (row: CatalogRow) => stateLabel(row.state) }
          },
          cell: ({ getValue }) => (
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium',
                STATE_STYLES[getValue()].badge
              )}
            >
              {stateLabel(getValue())}
            </span>
          )
        }),
        helper.accessor('featured', {
          header: t('featuredLabel'),
          size: 120,
          meta: {
            label: t('featuredLabel'),
            format: (v) => (v ? t('featuredYes') : t('featuredNo')),
            export: {
              value: (row: CatalogRow) =>
                row.featured ? t('featuredYes') : t('featuredNo')
            }
          },
          cell: ({ getValue }) =>
            getValue() ? (
              <span className="flex items-center gap-1 text-sm">
                <Star className="size-3.5" aria-hidden="true" />
                {t('featuredYes')}
              </span>
            ) : (
              <span className="text-muted-foreground">{t('featuredNo')}</span>
            )
        }),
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
        helper.accessor('order', {
          header: t('order'),
          size: 90,
          meta: {
            label: t('order'),
            align: 'end',
            export: { format: 'integer' },
            format: (v) => f.number(v)
          }
        }),
        helper.accessor('photoCount', {
          header: t('photos'),
          size: 90,
          meta: {
            label: t('photos'),
            align: 'end',
            export: { format: 'integer' },
            format: (v) => f.number(v)
          }
        }),
        helper.accessor('available', {
          header: t('available'),
          size: 140,
          meta: {
            label: t('available'),
            align: 'end',
            export: { format: 'integer' },
            format: (v) => f.number(v)
          }
        }),
        helper.accessor('healthLabel', {
          header: t('health'),
          size: 200,
          meta: { label: t('health') },
          cell: ({ row, getValue }) =>
            row.original.issue ? (
              <span className="text-destructive flex items-center gap-1 text-xs">
                <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{getValue()}</span>
              </span>
            ) : (
              <span className="text-muted-foreground text-xs">
                {getValue()}
              </span>
            )
        })
      ]),
    [t, tFav, f, showFavorites]
  )

  const openOnSite = (row: CatalogRow) => {
    const url = siteCatalogUrl(row.slug)
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }

  const rowActions = (row: CatalogRow): DataTableAction[] => [
    {
      id: 'edit-catalog',
      label: t('edit'),
      icon: GalleryHorizontalEnd,
      primary: true,
      onSelect: () => onEdit(row)
    },
    ...(row.state === 'published' && row.slug
      ? [
          {
            id: 'view-on-site',
            label: t('viewOnSite'),
            icon: ExternalLink,
            onSelect: () => openOnSite(row)
          }
        ]
      : [])
  ]

  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      storageKey="admin-catalog"
      exportFileName={t('exportFileName')}
      isLoading={isLoading}
      searchPlaceholder={t('search')}
      initialSorting={[{ id: 'order', desc: false }]}
      rowActions={rowActions}
      detailLabel={(row) => row.modelName}
      views={[
        { id: 'all', label: t('views.all') },
        {
          id: 'published',
          label: t('views.published'),
          filter: (row: CatalogRow) => row.state === 'published'
        },
        {
          id: 'unpublished',
          label: t('views.unpublished'),
          filter: (row: CatalogRow) => row.state !== 'published'
        },
        {
          id: 'featured',
          label: t('views.featured'),
          filter: (row: CatalogRow) => row.featured
        },
        {
          id: 'problems',
          label: t('views.problems'),
          filter: (row: CatalogRow) => Boolean(row.issue)
        }
      ]}
      renderMobileItem={(row) => (
        <div className="flex items-center gap-3">
          <Thumb row={row} label={t('noPhoto')} className="size-11" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{row.modelName}</div>
            <div className="text-muted-foreground truncate text-xs">
              {row.categoryName} · {t('photoCount', { count: row.photoCount })}
            </div>
            {row.issue && (
              <div className="text-destructive flex items-center gap-1 truncate text-xs">
                <TriangleAlert className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{row.healthLabel}</span>
              </div>
            )}
          </div>
          <div className="flex flex-col items-end gap-1">
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium',
                STATE_STYLES[row.state].badge
              )}
            >
              {stateLabel(row.state)}
            </span>
            {row.featured && (
              <span className="flex items-center gap-1 text-xs">
                <Star className="size-3" aria-hidden="true" />
                {t('featuredYes')}
              </span>
            )}
          </div>
        </div>
      )}
      renderDetail={(row, ctx) => (
        <DetailPanel>
          <DetailHeader
            overline={t('title')}
            title={row.modelName}
            subtitle={row.categoryName}
            onClose={ctx.close}
            onNext={ctx.next}
            onPrevious={ctx.previous}
            actions={
              <IconAction label={t('edit')} onClick={() => onEdit(row)}>
                <GalleryHorizontalEnd />
              </IconAction>
            }
          />
          <DetailDivider />
          <DetailBody>
            <DetailSection title={t('publication')}>
              <DetailField
                label={t('publication')}
                value={stateLabel(row.state)}
              />
              <DetailField
                label={t('featuredLabel')}
                value={row.featured ? t('featuredYes') : t('featuredNo')}
              />
              <DetailField label={t('order')} value={f.number(row.order)} />
              <DetailField
                label={t('photos')}
                value={t('photoCount', { count: row.photoCount })}
              />
              <DetailField
                label={t('available')}
                value={t('availableCount', { count: row.available })}
              />
              {showFavorites && (
                <DetailField
                  label={tFav('column')}
                  value={tFav('detailValue', { ...favoritesOf(row) })}
                />
              )}
              <DetailField label={t('health')} value={row.healthLabel} />
            </DetailSection>
          </DetailBody>
          <DetailDivider />
          <DetailFooter>
            <DetailStamp
              tone={STATE_STYLES[row.state].tone}
              label={stateLabel(row.state)}
            />
            <DetailActions actions={rowActions(row)} />
          </DetailFooter>
        </DetailPanel>
      )}
    />
  )
}
