import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { HomeView } from '../_components/HomeView'
import { getActiveCampaignSafe } from '../_lib/campaign-data'
import {
  getFeaturedItems,
  getResellerSignupUrl,
  getSiteSettings
} from '../_lib/site-data'

// ISR: destaques e configuracoes se renovam a cada 60 s.
export const revalidate = 60

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Home' })
  return {
    title: { absolute: t('metaTitle') },
    description: t('metaDescription')
  }
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  // Backend fora do ar: as duas funcoes capturam o erro (secao de destaques vazia).
  const [items, settings, campaign] = await Promise.all([
    getFeaturedItems(4),
    getSiteSettings(),
    getActiveCampaignSafe()
  ])

  return (
    <HomeView
      items={items}
      whatsappUrl={settings.whatsappUrl}
      instagramUrl={settings.instagramUrl}
      signupUrl={getResellerSignupUrl()}
      campaignHome={campaign?.home}
    />
  )
}
