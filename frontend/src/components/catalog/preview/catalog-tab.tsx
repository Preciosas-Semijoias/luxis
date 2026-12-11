'use client'

import { useTranslations } from 'next-intl'
import {
  catalogPageOf,
  MAX_QUERY_LENGTH,
  siteCategories,
  type SitePreview
} from '@/lib/catalog-preview'
import { cn } from '@/lib/utils'
import { PieceGrid, type PreviewActions } from './piece-grid'
import { DeviceFrame, type Device, SiteButton, TabHint } from './site-chrome'

export type CatalogFilterState = {
  categoryId?: string
  q: string
  page: number
}

export const EMPTY_FILTER: CatalogFilterState = { q: '', page: 1 }

type CatalogTabProps = {
  preview: SitePreview
  device: Device
  actions: PreviewActions
  filter: CatalogFilterState
  onFilterChange: (filter: CatalogFilterState) => void
}

function Chip({
  active,
  onClick,
  children
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors',
        active
          ? 'border-site-primary bg-site-primary text-white'
          : 'border-site-border-strong bg-site-surface text-site-text'
      )}
    >
      {children}
    </button>
  )
}

/** A grade de /catalogo: filtro por categoria, busca e páginas de 12. */
export function CatalogTab({
  preview,
  device,
  actions,
  filter,
  onFilterChange
}: CatalogTabProps) {
  const t = useTranslations('CatalogPage')
  const categories = siteCategories(preview.visible)
  // Categoria que deixou de ter peça visível some do site: o filtro some junto.
  const categoryId = categories.some((c) => c.id === filter.categoryId)
    ? filter.categoryId
    : undefined
  const result = catalogPageOf(preview.visible, {
    categoryId,
    q: filter.q,
    page: filter.page
  })
  const filtered = !!categoryId || filter.q.trim() !== ''
  // Vizinhos são buscados em toda a lista filtrada, não só na página.
  const everything = catalogPageOf(preview.visible, {
    categoryId,
    q: filter.q,
    pageSize: Number.MAX_SAFE_INTEGER
  }).items

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <h2 className="sr-only">{t('catalog.title')}</h2>
      <TabHint title={`${t('catalog.intro')} ${t('catalog.hint')}`}>
        {t('catalog.hint')}
      </TabHint>

      <DeviceFrame device={device} label={t('catalog.frameLabel')}>
        <div className="px-4 py-6">
          <h3 className="font-site-heading text-site-primary text-3xl font-semibold">
            {t('site.catalogTitle')}
          </h3>
          <p className="text-site-text mt-1 mb-4 text-sm">
            {t('site.catalogLead')}
          </p>

          <div className="flex flex-col gap-3">
            <div role="search">
              <label htmlFor="preview-q" className="sr-only">
                {t('site.searchLabel')}
              </label>
              <input
                id="preview-q"
                type="search"
                value={filter.q}
                maxLength={MAX_QUERY_LENGTH}
                placeholder={t('site.searchPlaceholder')}
                onChange={(event) =>
                  onFilterChange({ ...filter, q: event.target.value, page: 1 })
                }
                className="border-site-border-strong bg-site-surface text-site-text placeholder:text-site-muted min-h-11 w-full rounded-md border px-4 text-base"
              />
            </div>
            {categories.length > 0 && (
              <nav aria-label={t('site.categoriesLabel')}>
                <ul className="flex flex-wrap gap-2">
                  <li>
                    <Chip
                      active={!categoryId}
                      onClick={() =>
                        onFilterChange({
                          ...filter,
                          categoryId: undefined,
                          page: 1
                        })
                      }
                    >
                      {t('site.allCategories')}
                    </Chip>
                  </li>
                  {categories.map((category) => (
                    <li key={category.id}>
                      <Chip
                        active={categoryId === category.id}
                        onClick={() =>
                          onFilterChange({
                            ...filter,
                            categoryId: category.id,
                            page: 1
                          })
                        }
                      >
                        {category.name}
                      </Chip>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            {filtered && (
              <div>
                <SiteButton
                  variant="ghost"
                  onClick={() => onFilterChange(EMPTY_FILTER)}
                >
                  {t('site.clearFilters')}
                </SiteButton>
              </div>
            )}
          </div>

          <div className="mt-4">
            {result.items.length === 0 ? (
              <div
                role="status"
                className="flex flex-col items-center gap-2 py-10 text-center"
              >
                <h4 className="font-site-heading text-2xl font-semibold">
                  {t('site.emptyTitle')}
                </h4>
                <p className="text-site-muted max-w-prose text-sm">
                  {t('site.emptyText')}
                </p>
              </div>
            ) : (
              <>
                <p
                  className="text-site-muted mb-3 text-sm"
                  aria-live="polite"
                  data-testid="catalog-count"
                >
                  {t('site.resultCount', { count: result.total })}
                </p>
                <PieceGrid
                  items={result.items}
                  orderList={everything}
                  device={device}
                  actions={actions}
                  label={t('site.listLabel')}
                />
                {result.pages > 1 && (
                  <nav
                    aria-label={t('site.paginationLabel')}
                    className="mt-6 flex flex-wrap items-center justify-center gap-3"
                  >
                    {result.page > 1 && (
                      <SiteButton
                        variant="secondary"
                        onClick={() =>
                          onFilterChange({ ...filter, page: result.page - 1 })
                        }
                      >
                        {t('site.previousPage')}
                      </SiteButton>
                    )}
                    <span className="text-site-muted text-sm">
                      {t('site.pageOf', {
                        page: result.page,
                        total: result.pages
                      })}
                    </span>
                    {result.page < result.pages && (
                      <SiteButton
                        variant="secondary"
                        onClick={() =>
                          onFilterChange({ ...filter, page: result.page + 1 })
                        }
                      >
                        {t('site.nextPage')}
                      </SiteButton>
                    )}
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
      </DeviceFrame>
    </div>
  )
}
