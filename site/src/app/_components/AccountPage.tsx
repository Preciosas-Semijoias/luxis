import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { type ReactNode, Suspense } from 'react'
import { Container, Section } from '@/components/ui/Container'
import { PageHeader } from './PageHeader'

// Páginas de conta não entram em buscadores (são por pessoa) e usam
// `useSearchParams` no cliente, por isso o Suspense.
export async function accountMetadata(
  locale: string,
  key: 'create' | 'login' | 'recover' | 'area'
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'Account.pages' })
  return {
    title: t(`${key}.metaTitle`),
    robots: { index: false, follow: false }
  }
}

// Altura mínima do "Carregando" por página (formulário em 390 px: ~408, ~414 e
// ~212 px). Sem ela, o formulário entra e empurra o rodapé (CLS ~0,3).
const FALLBACK_MIN_HEIGHT: Record<
  'create' | 'login' | 'recover' | 'area',
  string
> = {
  login: 'min-h-[25rem]',
  create: 'min-h-[25.5rem]',
  recover: 'min-h-[13rem]',
  area: ''
}

export async function AccountPage({
  locale,
  pageKey,
  wide,
  children
}: {
  locale: string
  pageKey: 'create' | 'login' | 'recover' | 'area'
  wide?: boolean
  children: ReactNode
}) {
  setRequestLocale(locale)
  const t = await getTranslations('Account.pages')
  const tc = await getTranslations('Common')
  return (
    <>
      <PageHeader title={t(`${pageKey}.title`)} lead={t(`${pageKey}.lead`)} />
      <Section>
        <Container className={wide ? 'max-w-3xl' : 'max-w-lg'}>
          <Suspense
            fallback={
              <p
                role="status"
                className={`text-muted ${FALLBACK_MIN_HEIGHT[pageKey]}`}
              >
                {tc('loading')}
              </p>
            }
          >
            {children}
          </Suspense>
        </Container>
      </Section>
    </>
  )
}
