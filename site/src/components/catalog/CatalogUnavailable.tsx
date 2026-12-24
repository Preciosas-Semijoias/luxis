import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/Button'
import { Container, Section } from '@/components/ui/Container'

// Sem `code`: o link não vale mais. Com `code`: só a peça saiu do estoque da
// revendedora, e a volta é para a lista dela.
export function CatalogUnavailable({ code }: { code?: string }) {
  const t = useTranslations('Catalog')
  return (
    <Section>
      <Container className="flex flex-col items-center gap-4 text-center">
        <h1 role="status" className="max-w-prose text-2xl font-semibold">
          {code ? t('itemUnavailable') : t('unavailable')}
        </h1>
        {code && <Button href={`/r/${code}`}>{t('viewCatalog')}</Button>}
      </Container>
    </Section>
  )
}
