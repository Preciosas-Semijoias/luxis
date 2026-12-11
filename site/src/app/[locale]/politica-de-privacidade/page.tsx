import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { placeholders } from '@/content/placeholders'
import { LegalDocument } from '../../_components/LegalDocument'

type Props = { params: Promise<{ locale: string }> }

// Rascunho juridico (H4): fora dos buscadores ate a revisao.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Privacy' })
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    robots: { index: false, follow: true }
  }
}

export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('Privacy')
  return (
    <LegalDocument
      title={t('title')}
      sections={placeholders.privacy.sections}
    />
  )
}
