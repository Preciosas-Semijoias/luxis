import { useTranslations } from 'next-intl'
import type { PublicCatalogItemDto } from '@/api/model'
import { Button } from '@/components/ui/Button'
import { Container, Section } from '@/components/ui/Container'
import { Gallery } from '@/components/ui/Gallery'
import { AddToCartButton } from '../cart/AddToCartButton'
import { FavoriteButton } from '../favorites/FavoriteButton'
import { PromoPrice } from './PromoPrice'
import { RegionStock } from './RegionStock'
import { ScopedButton } from '../scope/ScopedButton'
import { buildWhatsappUrl } from '../../app/_lib/whatsapp'
import {
  buildProductJsonLd,
  buildProductWhatsappMessage,
  serializeJsonLd
} from '../../app/_lib/product-seo'

type ProductViewProps = {
  item: PublicCatalogItemDto
  // Numero cru do WhatsApp da administracao (null se nao houver).
  whatsappNumber: string | null
  instagramUrl: string
  // URL absoluta da pagina (mensagem do WhatsApp e JSON-LD).
  pageUrl: string
  // Falso nas páginas que ficam fora dos buscadores (link da revendedora).
  jsonLd?: boolean
}

export function ProductView({
  item,
  whatsappNumber,
  instagramUrl,
  pageUrl,
  jsonLd = true
}: ProductViewProps) {
  const t = useTranslations('Product')
  const whatsappUrl = buildWhatsappUrl(
    whatsappNumber,
    buildProductWhatsappMessage(item.name, pageUrl)
  )
  const images = item.images.map((image) => ({
    src: image.url,
    alt: image.alt || item.name,
    focusX: image.focusX,
    focusY: image.focusY
  }))

  return (
    <Section className="pt-6 sm:pt-10">
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(buildProductJsonLd(item, pageUrl))
          }}
        />
      )}
      <Container className="flex flex-col gap-6">
        <div>
          <ScopedButton href="/catalogo" variant="ghost" size="sm">
            {t('backToCatalog')}
          </ScopedButton>
        </div>
        <div className="grid items-start gap-8 lg:grid-cols-2">
          {images.length > 0 ? (
            <Gallery images={images} />
          ) : (
            <div className="flex aspect-square items-center justify-center rounded-lg bg-secondary/50 text-muted">
              {t('noImage')}
            </div>
          )}
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted">
              {t('category')}: {item.category.name}
            </p>
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-4xl font-semibold text-primary">
                {item.name}
              </h1>
              <FavoriteButton slug={item.slug} name={item.name} />
            </div>
            <PromoPrice
              price={item.price}
              promotion={item.promotion}
              size="page"
            />
            <RegionStock slug={item.slug} />
            {item.available && (
              <p className="font-medium text-primary">{t('available')}</p>
            )}
            {item.description && (
              <div>
                <h2 className="mb-1 text-xl font-semibold">
                  {t('descriptionTitle')}
                </h2>
                <p className="max-w-prose whitespace-pre-line">
                  {item.description}
                </p>
              </div>
            )}
            <div className="flex flex-col gap-3">
              <AddToCartButton product={item} />
              {/* Alternativa secundária: conversa direta com a administração. */}
              {whatsappUrl ? (
                <Button
                  href={whatsappUrl}
                  variant="secondary"
                  data-general-only
                >
                  {t('talkDirect')}
                </Button>
              ) : (
                <Button
                  href={instagramUrl}
                  variant="secondary"
                  data-general-only
                >
                  {t('buyInstagram')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </Container>
    </Section>
  )
}
