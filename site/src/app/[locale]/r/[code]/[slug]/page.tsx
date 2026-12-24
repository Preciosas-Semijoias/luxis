import type { Metadata } from 'next'
import { permanentRedirect } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { cache } from 'react'
import { CatalogUnavailable } from '@/components/catalog/CatalogUnavailable'
import { ProductView } from '@/components/catalog/ProductView'
import { Button } from '@/components/ui/Button'
import { Container, Section } from '@/components/ui/Container'
import { scopedHref } from '@/lib/catalog-scope'
import {
  getResellerCatalog,
  getResellerCatalogItem
} from '../../../../_lib/reseller-catalog-data'
import { getSiteSettings } from '../../../../_lib/site-data'
import { absoluteUrl } from '../../../../_lib/site-url'

export const revalidate = 0

type Props = {
  params: Promise<{ locale: string; code: string; slug: string }>
}

const loadCatalog = cache(getResellerCatalog)
const loadItem = cache(getResellerCatalogItem)

const productPath = (code: string, slug: string) =>
  scopedHref(code, `/catalogo/${encodeURIComponent(slug)}`)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, code, slug } = await params
  const t = await getTranslations({ locale, namespace: 'Product' })
  const result = await loadItem(code, slug)
  return {
    title: result.state === 'found' ? result.item.name : t('metaTitleFallback'),
    robots: { index: false, follow: false }
  }
}

export default async function ResellerProductPage({ params }: Props) {
  const { locale, code, slug } = await params
  setRequestLocale(locale)

  const [catalog, result, settings] = await Promise.all([
    loadCatalog(code),
    loadItem(code, slug),
    getSiteSettings()
  ])
  if (catalog.state === 'not-found') return <CatalogUnavailable />
  if (result.state === 'not-found') return <CatalogUnavailable code={code} />

  if (result.state === 'error') {
    const t = await getTranslations({ locale, namespace: 'Product' })
    return (
      <Section>
        <Container className="flex flex-col items-center gap-3 text-center">
          <h1 role="status" className="text-3xl font-semibold">
            {t('errorTitle')}
          </h1>
          <p className="max-w-prose text-muted">{t('errorText')}</p>
          <Button href={`/r/${code}`}>{t('backToCatalog')}</Button>
        </Container>
      </Section>
    )
  }

  // Link antigo de um modelo unido a outro: a API responde com o slug canônico.
  if (result.item.slug !== slug) {
    permanentRedirect(productPath(code, result.item.slug))
  }

  return (
    <ProductView
      item={result.item}
      whatsappNumber={settings.whatsappNumber}
      instagramUrl={settings.instagramUrl}
      pageUrl={absoluteUrl(productPath(code, result.item.slug))}
      jsonLd={false}
    />
  )
}
