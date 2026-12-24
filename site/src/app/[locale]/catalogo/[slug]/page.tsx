import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { cache } from 'react'
import { ProductView } from '@/components/catalog/ProductView'
import { ScopedButton } from '@/components/scope/ScopedButton'
import { Container, Section } from '@/components/ui/Container'
import { getCatalogItem } from '../../../_lib/catalog-data'
import { getSiteSettings } from '../../../_lib/site-data'
import { absoluteUrl } from '../../../_lib/site-url'

// ISR: pagina da peca renovada a cada 60 s; nenhuma peca e pre-gerada no build
// (o backend pode estar fora do ar), elas sao geradas no primeiro acesso.
export const revalidate = 60

type Props = { params: Promise<{ locale: string; slug: string }> }

// Metadados e pagina compartilham a mesma busca.
const loadItem = cache(getCatalogItem)

const productPath = (slug: string) => `/catalogo/${encodeURIComponent(slug)}`

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  const t = await getTranslations({ locale, namespace: 'Product' })
  const result = await loadItem(slug)
  if (result.state !== 'found') return { title: t('metaTitleFallback') }

  const { item } = result
  const description =
    item.description?.slice(0, 200) ||
    t('metaDescriptionFallback', {
      name: item.name,
      category: item.category.name
    })
  const url = absoluteUrl(productPath(item.slug))
  const image = item.images[0]
  return {
    title: item.name,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: item.name,
      description,
      url,
      type: 'website',
      ...(image && {
        images: [{ url: image.url, alt: image.alt || item.name }]
      })
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: item.name,
      description,
      ...(image && { images: [image.url] })
    }
  }
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params
  setRequestLocale(locale)

  const [result, settings] = await Promise.all([
    loadItem(slug),
    getSiteSettings()
  ])
  if (result.state === 'not-found') notFound()
  // Link antigo de um modelo unido a outro: a API responde com o slug canônico.
  if (result.state === 'found' && result.item.slug !== slug)
    permanentRedirect(productPath(result.item.slug))

  if (result.state === 'error') {
    const t = await getTranslations({ locale, namespace: 'Product' })
    return (
      <Section>
        <Container className="flex flex-col items-center gap-3 text-center">
          <h1 role="status" className="text-3xl font-semibold">
            {t('errorTitle')}
          </h1>
          <p className="max-w-prose text-muted">{t('errorText')}</p>
          <ScopedButton href="/catalogo">{t('backToCatalog')}</ScopedButton>
        </Container>
      </Section>
    )
  }

  return (
    <ProductView
      item={result.item}
      whatsappNumber={settings.whatsappNumber}
      instagramUrl={settings.instagramUrl}
      pageUrl={absoluteUrl(productPath(result.item.slug))}
    />
  )
}
