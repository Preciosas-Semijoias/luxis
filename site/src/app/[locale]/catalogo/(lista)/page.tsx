import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { CatalogView } from '@/components/catalog/CatalogView'
import { getActiveCampaignSafe } from '../../../_lib/campaign-data'
import { getCatalogPage, getCategories } from '../../../_lib/catalog-data'
import {
  normalizeCatalogParams,
  type RawSearchParams
} from '../../../_lib/catalog-params'
import { getSiteSettings } from '../../../_lib/site-data'
import { absoluteUrl } from '../../../_lib/site-url'

// ISR: as chamadas ao backend usam cache de 60 s.
export const revalidate = 60

type Props = {
  params: Promise<{ locale: string }>
  searchParams: Promise<RawSearchParams>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Catalog' })
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    alternates: { canonical: absoluteUrl('/catalogo') },
    openGraph: {
      title: t('metaTitle'),
      description: t('metaDescription'),
      url: absoluteUrl('/catalogo')
    }
  }
}

export default async function CatalogPage({ params, searchParams }: Props) {
  const { locale } = await params
  setRequestLocale(locale)
  // Parametros da URL sao entrada publica: normaliza antes de usar.
  const query = normalizeCatalogParams(await searchParams)

  // Todas as funcoes capturam falhas do backend (estado de erro, sem quebrar a pagina).
  const [result, categories, settings, campaign] = await Promise.all([
    getCatalogPage(query),
    getCategories(),
    getSiteSettings(),
    getActiveCampaignSafe()
  ])

  return (
    <CatalogView
      params={query}
      categories={categories}
      result={result}
      instagramUrl={settings.instagramUrl}
      campaign={campaign}
    />
  )
}
