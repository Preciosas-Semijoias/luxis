'use client'

import { useState } from 'react'
import { ExternalLink, Pencil, TriangleAlert } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Thumb } from '@/components/ui/thumb'
import { Combobox } from '@/components/ui/combobox'
import { Button } from '@/components/ui/button'
import { siteCatalogUrl } from '@/lib/catalog-page'
import {
  formatSitePrice,
  type PreviewItem,
  type SitePreview
} from '@/lib/catalog-preview'
import { photoObjectPosition } from '@/lib/photo'
import { cn } from '@/lib/utils'
import { useHideReasonLabel } from './hide-reasons'
import { DeviceFrame, type Device, SiteButton } from './site-chrome'

type PieceTabProps = {
  preview: SitePreview
  selectedId?: string
  onSelect: (id: string) => void
  device: Device
  onEdit: (item: PreviewItem) => void
  onBack: () => void
}

/** Detalhe de uma peça como a cliente vê: galeria, preço, descrição e botão. */
export function PieceTab({
  preview,
  selectedId,
  onSelect,
  device,
  onEdit,
  onBack
}: PieceTabProps) {
  const t = useTranslations('CatalogPage')
  const reasonLabel = useHideReasonLabel()
  const entries = [
    ...preview.visible.map((item) => ({ item, reasons: [] as never[] })),
    ...preview.hidden
  ]
  const current = entries.find((entry) => entry.item.id === selectedId)
  const pickerId = 'catalog-piece-picker'

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <h2 className="sr-only">{t('piece.title')}</h2>
      <div className="flex shrink-0 flex-col gap-1">
        <div className="flex items-center gap-2" title={t('piece.intro')}>
          <label htmlFor={pickerId} className="shrink-0 text-sm font-medium">
            {t('piece.pick')}
          </label>
          <Combobox
            id={pickerId}
            value={current?.item.id ?? ''}
            onValueChange={onSelect}
            groups={[
              {
                label: t('piece.groupVisible'),
                options: preview.visible.map((item) => ({
                  value: item.id,
                  label: item.name
                }))
              },
              {
                label: t('piece.groupHidden'),
                options: preview.hidden.map(({ item }) => ({
                  value: item.id,
                  label: item.name
                }))
              }
            ].filter((group) => group.options.length > 0)}
            placeholder={t('piece.pickPlaceholder')}
            searchPlaceholder={t('piece.pickSearch')}
            emptyText={t('piece.pickEmpty')}
            className="flex-1 md:max-w-md"
          />
        </div>
        {current && current.reasons.length > 0 && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          >
            <TriangleAlert
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            {t('piece.hiddenWarning', {
              reasons: current.reasons.map(reasonLabel).join(', ')
            })}
          </p>
        )}
      </div>

      {!current ? (
        <p
          role="status"
          className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm"
        >
          {t('piece.empty')}
        </p>
      ) : (
        <>
          <PieceDetail
            key={current.item.id}
            item={current.item}
            device={device}
            onBack={onBack}
          />
          <div className="bg-background flex shrink-0 flex-wrap gap-2 border-t pt-2">
            <Button
              type="button"
              className="min-h-11 md:min-h-9"
              onClick={() => onEdit(current.item)}
            >
              <Pencil className="mr-2 size-4" aria-hidden="true" />
              {t('piece.edit')}
            </Button>
            {current.reasons.length === 0 &&
              siteCatalogUrl(current.item.slug) && (
                <Button
                  asChild
                  variant="outline"
                  className="min-h-11 md:min-h-9"
                >
                  <a
                    href={siteCatalogUrl(current.item.slug) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="mr-2 size-4" aria-hidden="true" />
                    {t('viewOnSite')}
                  </a>
                </Button>
              )}
          </div>
        </>
      )}
    </div>
  )
}

function PieceDetail({
  item,
  device,
  onBack
}: {
  item: PreviewItem
  device: Device
  onBack: () => void
}) {
  const t = useTranslations('CatalogPage')
  const [index, setIndex] = useState(0)
  const main = item.images[index] ?? item.images[0]
  const desktop = device === 'desktop'

  return (
    <DeviceFrame device={device} label={t('piece.frameLabel')}>
      <div className="flex flex-col gap-5 px-4 py-6">
        <div>
          <SiteButton variant="ghost" className="-ml-3" onClick={onBack}>
            {t('site.backToCatalog')}
          </SiteButton>
        </div>
        <div className={cn('grid items-start gap-6', desktop && 'grid-cols-2')}>
          <div className="flex flex-col gap-2">
            {main ? (
              <div className="bg-site-secondary/50 relative aspect-[3/4] w-full overflow-hidden">
                <img
                  src={main.url}
                  alt={main.alt || item.name}
                  style={{ objectPosition: photoObjectPosition(main) }}
                  className="absolute inset-0 size-full object-cover"
                />
              </div>
            ) : (
              <div className="bg-site-secondary/50 text-site-muted flex aspect-[3/4] items-center justify-center">
                {t('site.noImage')}
              </div>
            )}
            {item.images.length > 1 && (
              <ul
                aria-label={t('piece.galleryLabel')}
                className="flex flex-wrap gap-2"
              >
                {item.images.map((image, i) => (
                  <li key={image.url}>
                    <button
                      type="button"
                      aria-label={t('piece.photo', { n: i + 1 })}
                      aria-current={i === index}
                      onClick={() => setIndex(i)}
                      className={cn(
                        'aspect-[3/4] w-12 overflow-hidden rounded-md border-2',
                        i === index
                          ? 'border-site-primary'
                          : 'border-site-border'
                      )}
                    >
                      <Thumb
                        src={image.url}
                        alt=""
                        width={96}
                        height={128}
                        style={{ objectPosition: photoObjectPosition(image) }}
                        className="size-full"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <p className="text-site-muted text-sm">
              {t('site.category')}: {item.categoryName}
            </p>
            <h3 className="font-site-heading text-site-primary text-4xl leading-tight font-semibold">
              {item.name}
            </h3>
            <p className="text-3xl font-medium">
              {formatSitePrice(item.price)}
            </p>
            <p className="text-site-primary font-medium">
              {t('site.available')}
            </p>
            {item.description && (
              <div>
                <h4 className="font-site-heading mb-1 text-xl font-semibold">
                  {t('site.descriptionTitle')}
                </h4>
                <p className="max-w-prose text-sm whitespace-pre-line">
                  {item.description}
                </p>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <SiteButton disabled aria-describedby="piece-want-note">
                {t('site.want')}
              </SiteButton>
              <SiteButton variant="secondary" disabled>
                {t('site.talkDirect')}
              </SiteButton>
              <p id="piece-want-note" className="text-site-muted text-xs">
                {t('piece.wantNote')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </DeviceFrame>
  )
}
