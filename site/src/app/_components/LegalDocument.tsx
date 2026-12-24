import { useTranslations } from 'next-intl'
import { Container, Section } from '@/components/ui/Container'
import { ScopedButton } from '@/components/scope/ScopedButton'
import { PageHeader } from './PageHeader'

type LegalDocumentProps = {
  title: string
  sections: readonly {
    readonly title: string
    readonly body: readonly string[]
  }[]
}

// Pagina legal. Enquanto o texto nao for revisado por advogado(a) (H4),
// a faixa de rascunho abaixo fica sempre visivel.
export function LegalDocument({ title, sections }: LegalDocumentProps) {
  const t = useTranslations('Legal')

  return (
    <>
      <PageHeader title={title} />
      <Section className="pt-6 sm:pt-8">
        <Container className="flex max-w-3xl flex-col gap-8">
          <div
            role="note"
            className="rounded-lg border-2 border-accent-strong bg-surface p-4"
          >
            <p className="font-semibold text-accent-strong">
              <span className="mr-2 rounded-sm bg-accent-strong px-2 py-0.5 text-sm text-white">
                {t('draftBadge')}
              </span>
              {t('draftTitle')}
            </p>
            <p className="mt-2">{t('draftText')}</p>
          </div>

          {sections.map((section, index) => (
            <section key={section.title} aria-labelledby={`secao-${index}`}>
              <h2 id={`secao-${index}`} className="text-2xl font-semibold">
                {index + 1}. {section.title}
              </h2>
              <div className="mt-2 flex flex-col gap-3">
                {section.body.map((paragraph, i) => (
                  <p key={`${index}-${i}`}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}

          <div>
            <ScopedButton href="/" variant="secondary">
              {t('backHome')}
            </ScopedButton>
          </div>
        </Container>
      </Section>
    </>
  )
}
