import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Button } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { Container, Section } from '@/components/ui/Container'
import { placeholders } from '@/content/placeholders'
import { PageHeader } from '../../_components/PageHeader'
import { getSiteSettings } from '../../_lib/site-data'
import { buildWhatsappUrl } from '../../_lib/whatsapp'

export const revalidate = 60

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Contact' })
  return { title: t('metaTitle'), description: t('metaDescription') }
}

export default async function ContactPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('Contact')
  const settings = await getSiteSettings()
  const whatsappUrl = buildWhatsappUrl(
    settings.whatsappNumber,
    t('whatsappMessage')
  )

  return (
    <>
      <PageHeader title={t('title')}>
        <p className="max-w-prose text-lg" data-general-only>
          {placeholders.contact.lead}
        </p>
        {/* Dentro do link não há canal da administração para escolher. */}
        <p className="max-w-prose text-lg" data-link-only>
          {t('linkText')}
        </p>
      </PageHeader>
      <Section>
        <Container className="grid gap-4 md:grid-cols-2">
          <Card data-general-only>
            <CardBody className="items-start gap-3">
              <h2 className="text-2xl font-semibold">{t('whatsappTitle')}</h2>
              <p>{t('whatsappText')}</p>
              {whatsappUrl ? (
                <Button href={whatsappUrl}>{t('whatsappCta')}</Button>
              ) : (
                <p className="text-muted">{t('whatsappUnavailable')}</p>
              )}
            </CardBody>
          </Card>
          <Card data-general-only>
            <CardBody className="items-start gap-3">
              <h2 className="text-2xl font-semibold">{t('instagramTitle')}</h2>
              <p>{t('instagramText')}</p>
              <Button href={settings.instagramUrl} variant="secondary">
                {t('instagramCta')}
              </Button>
            </CardBody>
          </Card>
        </Container>
        <Container className="mt-8">
          <h2 className="text-2xl font-semibold">{t('hoursTitle')}</h2>
          <p className="mt-2 max-w-prose">{placeholders.contact.hours}</p>
        </Container>
      </Section>
    </>
  )
}
