import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { FavoritesView } from '@/components/favorites/FavoritesView'
import { PageHeader } from '../../_components/PageHeader'

type Props = { params: Promise<{ locale: string }> }

// Favoritos são por navegador/conta: fora dos buscadores (e fora do sitemap).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Favorites' })
  return {
    title: t('metaTitle'),
    robots: { index: false, follow: false }
  }
}

export default async function FavoritesPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('Favorites')
  return (
    <>
      <PageHeader title={t('title')} lead={t('lead')} />
      <FavoritesView />
    </>
  )
}
