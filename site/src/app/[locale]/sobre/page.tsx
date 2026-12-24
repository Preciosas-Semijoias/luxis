import type { Metadata } from 'next'
import Image from 'next/image'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Button } from '@/components/ui/Button'
import { ScopedButton } from '@/components/scope/ScopedButton'
import { Card, CardBody } from '@/components/ui/Card'
import { Container, Section } from '@/components/ui/Container'
import { placeholderImages, placeholders } from '@/content/placeholders'
import { PageHeader } from '../../_components/PageHeader'
import { WhatsappText } from '../../_components/WhatsappText'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'About' })
  return { title: t('metaTitle'), description: t('metaDescription') }
}

export default async function AboutPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('About')
  const copy = placeholders.about

  return (
    <>
      <PageHeader title={t('title')} lead={copy.lead} />

      <Section aria-labelledby="historia">
        <Container className="grid items-start gap-8 lg:grid-cols-2">
          <Image
            src={placeholderImages.about}
            alt={placeholders.images.about}
            width={1200}
            height={1200}
            priority
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="aspect-[4/3] w-full rounded-lg object-cover shadow-card"
          />
          <div className="flex flex-col gap-4">
            <h2 id="historia" className="text-3xl font-semibold">
              {t('storyTitle')}
            </h2>
            {copy.story.map((paragraph, index) => (
              <p key={`${index}-${paragraph.slice(0, 12)}`}>{paragraph}</p>
            ))}
          </div>
        </Container>
      </Section>

      <Section tone="soft" aria-labelledby="valores">
        <Container>
          <h2 id="valores" className="mb-6 text-3xl font-semibold">
            {t('valuesTitle')}
          </h2>
          <ul className="grid gap-4 md:grid-cols-3">
            {copy.values.map((value) => (
              <li key={value.title}>
                <Card className="h-full">
                  <CardBody>
                    <h3 className="text-xl font-semibold">{value.title}</h3>
                    <p>
                      {typeof value.text === 'string' ? (
                        value.text
                      ) : (
                        <WhatsappText {...value.text} />
                      )}
                    </p>
                  </CardBody>
                </Card>
              </li>
            ))}
          </ul>
        </Container>
      </Section>

      <Section>
        <Container className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <ScopedButton href="/catalogo" size="lg">
            {t('ctaCatalog')}
          </ScopedButton>
          <Button href="/contato" variant="secondary" size="lg">
            {t('ctaContact')}
          </Button>
        </Container>
      </Section>
    </>
  )
}
