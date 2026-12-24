import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { cache } from 'react'
import { CatalogUnavailable } from '@/components/catalog/CatalogUnavailable'
import { CatalogView } from '@/components/catalog/CatalogView'
import { getActiveCampaignSafe } from '../../../_lib/campaign-data'
import {
  normalizeCatalogParams,
  type RawSearchParams
} from '../../../_lib/catalog-params'
import {
  getResellerCatalog,
  getResellerCatalogPage,
  getResellerCategories
} from '../../../_lib/reseller-catalog-data'
import { getSiteSettings } from '../../../_lib/site-data'

// Sempre renderizada no pedido: o link, as peças e as categorias são buscados
// sem cache.
export const revalidate = 0

type Props = {
  params: Promise<{ locale: string; code: string }>
  searchParams: Promise<RawSearchParams>
}

// Metadados e página compartilham a mesma busca.
const loadCatalog = cache(getResellerCatalog)

export async function generateMetadata({
  params
}: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale, code } = await params
  const t = await getTranslations({ locale, namespace: 'Catalog' })
  const catalog = await loadCatalog(code)
  return {
    title:
      catalog.state === 'found'
        ? t('ownerTitle', { name: catalog.name })
        : t('metaTitle'),
    // Link pessoal: fora dos buscadores e sem endereço canônico.
    robots: { index: false, follow: false }
  }
}

export default async function ResellerCatalogPage({
  params,
  searchParams
}: Props) {
  const { locale, code } = await params
  setRequestLocale(locale)
  const catalog = await loadCatalog(code)
  if (catalog.state === 'not-found') return <CatalogUnavailable />

  const query = normalizeCatalogParams(await searchParams)
  const [result, categories, settings, campaign] = await Promise.all([
    catalog.state === 'found'
      ? getResellerCatalogPage(code, query)
      : ({ ok: false } as const),
    getResellerCategories(code),
    getSiteSettings(),
    getActiveCampaignSafe()
  ])

  return (
    <CatalogView
      base={`/r/${code}`}
      ownerName={catalog.state === 'found' ? catalog.name : undefined}
      params={query}
      categories={categories}
      result={result}
      instagramUrl={settings.instagramUrl}
      campaign={campaign}
    />
  )
}
