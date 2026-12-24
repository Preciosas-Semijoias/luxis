import type { Metadata } from 'next'
import Image from 'next/image'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Button } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { Container, Section } from '@/components/ui/Container'
import { placeholderImages, placeholders } from '@/content/placeholders'
import { PageHeader } from '../../_components/PageHeader'
import {
  getResellerSignupUrl,
  getSiteSettings,
  isExternalUrl
} from '../../_lib/site-data'
import { buildWhatsappUrl } from '../../_lib/whatsapp'

export const revalidate = 60

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Reseller' })
  return { title: t('metaTitle'), description: t('metaDescription') }
}

export default async function ResellerPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('Reseller')
  const settings = await getSiteSettings()
  const copy = placeholders.reseller

  // Sem URL de cadastro configurada o padrao e esta propria pagina: nao ha botao
  // de cadastro (seria um link para si mesma); fica o WhatsApp.
  const signupUrl = getResellerSignupUrl()
  const whatsappUrl = buildWhatsappUrl(
    settings.whatsappNumber,
    t('whatsappMessage')
  )

  return (
    <>
      <PageHeader title={t('title')} lead={copy.lead}>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          {isExternalUrl(signupUrl) && (
            <Button href={signupUrl} size="lg">
              {t('signupCta')}
            </Button>
          )}
          {whatsappUrl && (
            <Button
              href={whatsappUrl}
              variant={isExternalUrl(signupUrl) ? 'secondary' : 'primary'}
              size="lg"
              data-general-only
            >
              {t('whatsappCta')}
            </Button>
          )}
        </div>
      </PageHeader>

      <Section aria-labelledby="beneficios">
        <Container className="grid items-start gap-8 lg:grid-cols-2">
          <div>
            <h2 id="beneficios" className="mb-4 text-3xl font-semibold">
              {t('benefitsTitle')}
            </h2>
            <ul className="flex flex-col gap-4">
              {copy.benefits.map((benefit) => (
                <li key={benefit.title}>
                  <Card>
                    <CardBody>
                      <h3 className="text-xl font-semibold">{benefit.title}</h3>
                      <p>{benefit.text}</p>
                    </CardBody>
                  </Card>
                </li>
              ))}
            </ul>
          </div>
          <Image
            src={placeholderImages.reseller}
            alt={placeholders.images.reseller}
            width={1200}
            height={1200}
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="aspect-[4/3] w-full rounded-lg object-cover shadow-card"
          />
        </Container>
      </Section>

      <Section tone="soft" aria-labelledby="passos">
        <Container>
          <h2 id="passos" className="mb-4 text-3xl font-semibold">
            {t('stepsTitle')}
          </h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {copy.steps.map((step, index) => (
              <li key={step}>
                <Card className="h-full">
                  <CardBody>
                    <span
                      aria-hidden="true"
                      className="font-heading text-4xl text-accent-strong"
                    >
                      {index + 1}
                    </span>
                    <p>{step}</p>
                  </CardBody>
                </Card>
              </li>
            ))}
          </ol>
        </Container>
      </Section>
    </>
  )
}
