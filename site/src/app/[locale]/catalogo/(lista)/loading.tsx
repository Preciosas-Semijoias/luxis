import { useTranslations } from 'next-intl'
import { Container, Section } from '@/components/ui/Container'
import { Skeleton } from '@/components/ui/Skeleton'

// Esqueleto da listagem enquanto o servidor busca as pecas.
export default function CatalogLoading() {
  const t = useTranslations('Catalog')
  return (
    <Section className="pt-6 sm:pt-8">
      <Container className="flex flex-col gap-6">
        <p role="status" className="sr-only">
          {t('loadingLabel')}
        </p>
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-11 w-full" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <Skeleton key={i} className="aspect-[3/4] w-full" />
          ))}
        </div>
      </Container>
    </Section>
  )
}
