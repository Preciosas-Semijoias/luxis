import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/Button'
import { Container, Section } from '@/components/ui/Container'

// 404 em pt-BR, dentro do layout (cabecalho e rodape).
export default function NotFound() {
  const t = useTranslations('NotFound')
  return (
    <Section>
      <Container className="flex flex-col items-center gap-4 text-center">
        <h1 className="text-4xl font-semibold text-primary">{t('title')}</h1>
        <p className="max-w-prose">{t('text')}</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button href="/">{t('backHome')}</Button>
          <Button href="/catalogo" variant="secondary">
            {t('seeCatalog')}
          </Button>
        </div>
      </Container>
    </Section>
  )
}
