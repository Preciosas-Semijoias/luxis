import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { CartView } from '@/components/cart/CartView'
import { PageHeader } from '../../_components/PageHeader'

type Props = { params: Promise<{ locale: string }> }

// Carrinho é por navegador: fora dos buscadores (e fora do sitemap).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Cart' })
  return {
    title: t('metaTitle'),
    robots: { index: false, follow: false }
  }
}

export default async function CartPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('Cart')
  return (
    <>
      <PageHeader title={t('title')} lead={t('lead')} />
      <CartView />
    </>
  )
}
