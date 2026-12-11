'use client'

import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Combobox } from '@/components/ui/combobox'
import { Button } from '@/components/ui/button'
import { FavoritesCount } from '@/components/favorites/favorites-count'
import { topFavorited } from '@/lib/favorites-indicator'
import { homeFeatured, type SitePreview } from '@/lib/catalog-preview'
import { PieceGrid, type PreviewActions } from './piece-grid'
import { DeviceFrame, type Device, SiteButton, TabHint } from './site-chrome'

type FeaturedTabProps = {
  preview: SitePreview
  device: Device
  actions: PreviewActions
}

/** Destaques da página inicial, exatamente como a home do site os mostra. */
export function FeaturedTab({ preview, device, actions }: FeaturedTabProps) {
  const t = useTranslations('CatalogPage')
  const tFav = useTranslations('Favorites')
  const [candidate, setCandidate] = useState('')
  const home = homeFeatured(preview.visible)
  const allFeatured = preview.visible.filter((item) => item.featured)
  const overflowItems = allFeatured.slice(home.limit)
  const candidates = preview.visible.filter((item) => !item.featured)
  // Só entra quem alguém favoritou; se ninguém favoritou, a faixa some.
  const mostFavorited = topFavorited(preview.visible, 5)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 flex-col gap-1">
        <h2 className="sr-only">{t('featured.title')}</h2>
        <TabHint title={t('featured.intro', { limit: home.limit })}>
          <span data-testid="featured-fits" className="font-medium">
            {t('featured.fits', {
              shown: home.shown.length,
              limit: home.limit
            })}
          </span>
          {' · '}
          {t('featured.title')}
        </TabHint>
        {home.overflow > 0 && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          >
            <TriangleAlert
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            {t('featured.overflow', {
              count: home.overflow,
              limit: home.limit
            })}
          </p>
        )}
      </div>

      <DeviceFrame device={device} label={t('featured.frameLabel')}>
        <div className="bg-site-secondary/30 px-4 py-8">
          <h3 className="font-site-heading text-site-text mb-5 text-3xl font-semibold">
            {t('site.featuredTitle')}
          </h3>
          {home.shown.length > 0 ? (
            <>
              <PieceGrid
                items={home.shown}
                orderList={allFeatured}
                device={device}
                actions={actions}
                label={t('site.featuredListLabel')}
              />
              <div className="mt-6 flex justify-center">
                <SiteButton variant="secondary" disabled>
                  {t('site.featuredAll')}
                </SiteButton>
              </div>
            </>
          ) : (
            <p role="status" className="text-site-muted py-6 text-center">
              {t('site.featuredEmpty')}
            </p>
          )}
        </div>
        {mostFavorited.length > 0 && (
          <section
            aria-label={tFav('topTitle')}
            className="flex flex-col gap-2 border-t border-dashed px-4 py-4"
          >
            <h3 className="text-sm font-medium">{tFav('topTitle')}</h3>
            <p className="text-site-muted text-xs">{tFav('topHint')}</p>
            <ol className="flex flex-col gap-1">
              {mostFavorited.map((item, index) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => actions.onOpen(item)}
                    className="hover:bg-site-secondary/40 flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-sm"
                  >
                    <span className="text-site-muted w-5 tabular-nums">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                    <FavoritesCount source={item} />
                  </button>
                </li>
              ))}
            </ol>
          </section>
        )}
        {overflowItems.length > 0 && (
          <section
            aria-label={t('featured.overflowTitle')}
            className="flex flex-col gap-2 border-t border-dashed px-4 py-4"
          >
            <h3 className="text-sm font-medium">
              {t('featured.overflowTitle')}
            </h3>
            <p className="text-site-muted text-xs">
              {t('featured.overflowHint')}
            </p>
            <PieceGrid
              items={overflowItems}
              orderList={allFeatured}
              device={device}
              actions={actions}
              label={t('featured.overflowTitle')}
              dimmed
            />
          </section>
        )}
      </DeviceFrame>

      <div className="bg-background flex shrink-0 items-center gap-2 border-t pt-2">
        <label
          htmlFor="catalog-add-featured"
          className="sr-only text-sm font-medium sm:not-sr-only sm:shrink-0"
        >
          {t('featured.addLabel')}
        </label>
        <Combobox
          id="catalog-add-featured"
          value={candidate}
          onValueChange={setCandidate}
          disabled={candidates.length === 0}
          groups={[
            {
              options: candidates.map((item) => ({
                value: item.id,
                label: item.name
              }))
            }
          ]}
          placeholder={
            candidates.length === 0
              ? t('featured.addNone')
              : t('featured.addPlaceholder')
          }
          searchPlaceholder={t('featured.addSearch')}
          emptyText={t('featured.addEmpty')}
          className="flex-1 sm:max-w-sm"
        />
        <Button
          type="button"
          className="min-h-11 shrink-0 md:min-h-9"
          disabled={!candidate}
          onClick={() => {
            const item = candidates.find((c) => c.id === candidate)
            if (item) actions.onToggleFeatured(item)
            setCandidate('')
          }}
        >
          {t('featured.addButton')}
        </Button>
      </div>
    </div>
  )
}
