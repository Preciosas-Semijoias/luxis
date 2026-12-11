'use client'

import { type CSSProperties, type ReactNode, useState } from 'react'
import { ImagePlus, Loader2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import {
  DeviceFrame,
  type Device
} from '@/components/catalog/preview/site-chrome'
import { useCampaignPalettes } from '@/hooks/use-campaigns'
import { useMediaUpload } from '@/hooks/use-media-upload'
import type { CampaignFormValues } from '@/lib/campaigns'
import { photoObjectPosition } from '@/lib/photo'
import { cn } from '@/lib/utils'

export type PreviewImageField =
  | 'desktopImageUrl'
  | 'mobileImageUrl'
  | 'homeDesktopImageUrl'
  | 'homeMobileImageUrl'

export type PreviewPage = 'home' | 'catalog'

type Props = {
  draft: CampaignFormValues
  device: Device
  /** Qual página do site mostrar: o bloco da home ou o Catálogo (cabeçalho + vitrine). */
  page?: PreviewPage
  /** Soltar um arquivo sobre uma imagem do previewer: envia e devolve a URL do campo. */
  onImageDrop?: (field: PreviewImageField, url: string) => void
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)

/**
 * Área que aceita soltar uma imagem: envia pela política de campanha e avisa
 * qual campo recebeu a URL. O erro de envio aparece sobre a própria área.
 */
function DropArea({
  field,
  onImageDrop,
  className,
  style,
  children
}: {
  field: PreviewImageField
  onImageDrop?: Props['onImageDrop']
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  const t = useTranslations('Campaigns.preview')
  const { upload, uploading } = useMediaUpload('campaign')
  const [over, setOver] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function drop(file: File | undefined) {
    if (!file || !onImageDrop) return
    setError(null)
    try {
      const [url] = await upload([file])
      onImageDrop(field, url)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('dropError'))
    }
  }

  return (
    <div
      data-testid={`drop-${field}`}
      onDragOver={(e) => {
        if (!onImageDrop) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        void drop(e.dataTransfer?.files?.[0])
      }}
      className={cn('relative', className)}
      style={style}
    >
      {children}
      {(over || uploading) && (
        <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-black/50 text-sm text-white">
          {uploading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <ImagePlus className="size-4" />
          )}
          {uploading ? t('uploading') : t('dropHere')}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="absolute inset-x-0 bottom-0 z-10 bg-red-700 px-2 py-1 text-xs text-white"
        >
          {error}
        </p>
      )}
    </div>
  )
}

function Photo({
  url,
  focus,
  contain = false
}: {
  url: string
  focus: { focusX: number; focusY: number }
  /** Imagem inteira, sem recorte (cabeçalho); senão preenche o quadro (home). */
  contain?: boolean
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- previewer de admin
    <img
      src={url}
      alt=""
      className={cn(
        'absolute inset-0 h-full w-full',
        contain ? 'object-contain object-center' : 'object-cover'
      )}
      style={
        contain ? undefined : { objectPosition: photoObjectPosition(focus) }
      }
    />
  )
}

const SAMPLE_PRICES = [89.9, 129.9, 64.9, 159.9, 99.9, 74.9, 189.9, 54.9]

/**
 * Vitrine do Catálogo (busca, categorias e cartões) só para ver as cores da
 * paleta; reproduz a estrutura de site/src/components/catalog/CatalogView.
 */
function CatalogSample({ mobile }: { mobile: boolean }) {
  const t = useTranslations('Campaigns.preview')
  const locale = useLocale()
  const money = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', {
    style: 'currency',
    currency: 'BRL'
  })
  const cats = [
    t('all'),
    t('catRings'),
    t('catEarrings'),
    t('catNecklaces'),
    t('catBracelets')
  ]
  return (
    <div
      data-testid="catalog-sample"
      className={cn('flex flex-col gap-4 px-4 py-6', !mobile && 'px-8')}
    >
      <div className="flex gap-2">
        <input
          readOnly
          aria-label={t('search')}
          placeholder={t('searchPlaceholder')}
          className="border-site-border-strong bg-site-surface text-site-text placeholder:text-site-muted min-h-11 min-w-0 flex-1 rounded-md border px-4 text-base"
        />
        <span className="bg-site-primary inline-flex min-h-11 items-center rounded-md px-5 text-sm font-medium text-white">
          {t('search')}
        </span>
      </div>
      <ul className="flex flex-wrap gap-2">
        {cats.map((c, i) => (
          <li
            key={c}
            className={cn(
              'inline-flex min-h-9 items-center rounded-full border px-4 text-sm',
              i === 0
                ? 'bg-site-primary border-site-primary text-white'
                : 'border-site-border-strong text-site-text'
            )}
          >
            {c}
          </li>
        ))}
      </ul>
      <div
        data-testid="sample-grid"
        className={cn('grid gap-4', mobile ? 'grid-cols-2' : 'grid-cols-4')}
      >
        {SAMPLE_PRICES.map((price, i) => (
          <div
            key={price}
            data-testid="sample-card"
            className="flex flex-col gap-2"
          >
            <div className="bg-site-secondary relative aspect-[3/4] overflow-hidden rounded-lg">
              <span className="bg-site-surface text-site-primary absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-full">
                ♡
              </span>
            </div>
            <p className="text-site-text text-sm font-medium">
              {t('sampleName', { n: i + 1 })}
            </p>
            <p className="text-site-primary font-semibold tabular-nums">
              {money.format(price)}
            </p>
          </div>
        ))}
      </div>
      <p className="text-site-muted text-xs">{t('sampleHint')}</p>
    </div>
  )
}

/**
 * Previewer da campanha: aplica a paleta do rascunho por variáveis, mostra o
 * bloco da home e o cabeçalho do Catálogo como o site os desenha
 * (CampaignHeader/HomeView, com as classes escolhidas pelo aparelho e não pela
 * janela) e deixa soltar uma imagem sobre a própria imagem do previewer.
 */
export function CampaignPreview({
  draft,
  device,
  page = 'catalog',
  onImageDrop
}: Props) {
  const t = useTranslations('Campaigns.preview')
  const { data: palettes } = useCampaignPalettes()
  const mobile = device === 'mobile'

  const tokens = palettes?.find((p) => p.key === draft.palette)?.tokens ?? {}
  const vars = Object.fromEntries(
    Object.entries(tokens).map(([k, v]) => [`--color-site-${kebab(k)}`, v])
  )

  const headerFocus = mobile
    ? { focusX: draft.mobileFocusX, focusY: draft.mobileFocusY }
    : { focusX: draft.desktopFocusX, focusY: draft.desktopFocusY }
  const headerField: PreviewImageField = mobile
    ? 'mobileImageUrl'
    : 'desktopImageUrl'
  const headerUrl = mobile
    ? draft.mobileImageUrl || draft.desktopImageUrl
    : draft.desktopImageUrl || draft.mobileImageUrl
  const homeField: PreviewImageField = mobile
    ? 'homeMobileImageUrl'
    : 'homeDesktopImageUrl'
  const homeUrl = mobile
    ? draft.homeMobileImageUrl || draft.homeDesktopImageUrl
    : draft.homeDesktopImageUrl || draft.homeMobileImageUrl

  const headerHeight = mobile ? draft.mobileHeight : draft.desktopHeight
  const title = draft.title.trim() || t('titleFallback')
  const lead = draft.subtitle.trim() || t('leadFallback')
  const hasImage = !!headerUrl
  const mode = hasImage ? draft.headerMode : 'TEXT'

  const textBlock = (
    <div className="flex flex-col items-start gap-4">
      <h1
        className={cn(
          'text-site-primary text-4xl font-semibold',
          !mobile && 'text-5xl'
        )}
      >
        {title}
      </h1>
      <p className="max-w-prose text-lg">{lead}</p>
      {draft.buttonLabel.trim() && (
        <span className="bg-site-primary inline-flex min-h-11 items-center rounded-md px-5 text-sm font-medium text-white">
          {draft.buttonLabel.trim()}
        </span>
      )}
    </div>
  )

  return (
    <div
      style={vars}
      data-testid="campaign-preview"
      data-device={device}
      className="flex min-h-0 flex-1 flex-col"
    >
      <DeviceFrame device={device} label={t('frameLabel')}>
        {page === 'home' ? (
          <>
            {/* Bloco da home */}
            <section
              aria-label={t('homeLabel')}
              className={cn('px-4 py-8', !mobile && 'px-8 py-12')}
            >
              <div
                className={cn(
                  'grid items-center gap-8',
                  !mobile && 'grid-cols-2'
                )}
              >
                <div className="flex flex-col gap-5">
                  <h2 className="text-site-primary text-4xl font-semibold">
                    {draft.homeTitle.trim() || t('homeTitleDefault')}
                  </h2>
                  <p className="max-w-prose text-lg">
                    {draft.homeText.trim() || t('homeTextDefault')}
                  </p>
                </div>
                <DropArea
                  field={homeField}
                  onImageDrop={onImageDrop}
                  className="bg-site-secondary/50 aspect-square w-full overflow-hidden rounded-lg"
                >
                  {homeUrl ? (
                    <Photo url={homeUrl} focus={{ focusX: 50, focusY: 50 }} />
                  ) : (
                    <span className="text-site-muted absolute inset-0 flex items-center justify-center text-xs">
                      {t('homeImageDefault')}
                    </span>
                  )}
                </DropArea>
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Cabeçalho do Catálogo */}
            <section
              aria-label={t('headerLabel')}
              className="bg-site-secondary/40"
            >
              {mode === 'BANNER' ? (
                <DropArea
                  field={headerField}
                  onImageDrop={onImageDrop}
                  style={{ height: headerHeight }}
                  className="mx-auto w-full overflow-hidden"
                >
                  <Photo url={headerUrl} focus={headerFocus} contain />
                </DropArea>
              ) : mode === 'HERO' ? (
                <div
                  className={cn(
                    'grid items-center gap-8 px-4 py-8',
                    !mobile && 'grid-cols-2 px-8 py-16'
                  )}
                >
                  <DropArea
                    field={headerField}
                    onImageDrop={onImageDrop}
                    style={{ height: headerHeight }}
                    className={cn(
                      'w-full overflow-hidden',
                      !mobile && draft.heroSide === 'RIGHT' && 'order-last'
                    )}
                  >
                    <Photo url={headerUrl} focus={headerFocus} contain />
                  </DropArea>
                  {textBlock}
                </div>
              ) : (
                <div className={cn('px-4 py-12', !mobile && 'px-8 py-24')}>
                  {textBlock}
                </div>
              )}
            </section>
            <CatalogSample mobile={mobile} />
          </>
        )}
      </DeviceFrame>
    </div>
  )
}
