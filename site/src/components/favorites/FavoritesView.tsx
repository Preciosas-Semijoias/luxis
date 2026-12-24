'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'
import type { PublicCatalogBySlugsDto, PublicCatalogItemDto } from '@/api/model'
import { API_BASE } from '@/lib/account-api'
import { ProductCard } from '../catalog/ProductCard'
import { ScopedButton } from '../scope/ScopedButton'
import { Button } from '../ui/Button'
import { Container, Section } from '../ui/Container'
import { useSession } from '../account/SessionProvider'
import { useCartDrawers } from '../cart/CartDrawers'
import { useFavorites } from './FavoritesProvider'

// Na página: Section + Container; na gaveta: só o conteúdo.
function Wrapper({
  variant,
  className,
  children
}: {
  variant: 'page' | 'drawer'
  className?: string
  children: React.ReactNode
}) {
  if (variant === 'drawer') return <div className={className}>{children}</div>
  return (
    <Section>
      <Container className={className}>{children}</Container>
    </Section>
  )
}

type Resolved = {
  items: Record<string, PublicCatalogItemDto>
  missing: Set<string>
  renamed: Record<string, string>
}

async function fetchBySlugs(slugs: string[]): Promise<Resolved> {
  const res = await fetch(
    `${API_BASE}/catalog/by-slugs?slugs=${encodeURIComponent(slugs.join(','))}`,
    { credentials: 'same-origin', cache: 'no-store' }
  )
  if (!res.ok) throw new Error(`by-slugs ${res.status}`)
  const data = (await res.json()) as PublicCatalogBySlugsDto
  return {
    items: Object.fromEntries(data.items.map((item) => [item.slug, item])),
    missing: new Set(data.missing),
    renamed: data.renamed ?? {}
  }
}

// Peças salvas: os mesmos cartões do catálogo, buscados em lote. Peça que saiu
// do catálogo nunca aparece como à venda: vira "saiu do catálogo" com remover.
export function FavoritesView({
  variant = 'page'
}: {
  variant?: 'page' | 'drawer'
}) {
  const t = useTranslations('Favorites')
  const { slugs, ready, remove, applyRenamed } = useFavorites()
  const { status } = useSession()
  const { close } = useCartDrawers()
  const [resolved, setResolved] = useState<Resolved>({
    items: {},
    missing: new Set(),
    renamed: {}
  })
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const slugKey = slugs.join(',')
  useEffect(() => {
    if (!ready) return
    const unseen = slugs.filter(
      (slug) =>
        !(slug in resolved.items) &&
        !resolved.missing.has(slug) &&
        !(slug in resolved.renamed)
    )
    if (unseen.length === 0) return
    let alive = true
    setFailed(false)
    fetchBySlugs(slugs)
      .then((next) => {
        if (!alive) return
        setResolved(next)
        applyRenamed(next.renamed)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [ready, slugKey, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  if (!ready) {
    return (
      <Wrapper variant={variant}>
        <p role="status" className="min-h-40 text-muted">
          {t('loading')}
        </p>
      </Wrapper>
    )
  }

  const notice =
    status !== 'authenticated' ? (
      <p className="text-sm text-muted">{t('signInHint')}</p>
    ) : null

  if (slugs.length === 0) {
    return (
      <Wrapper variant={variant} className="flex flex-col items-start gap-4">
        <h2 className="text-2xl font-semibold">{t('emptyTitle')}</h2>
        <p>{t('emptyText')}</p>
        <ScopedButton
          href="/catalogo"
          onClick={variant === 'drawer' ? close : undefined}
        >
          {t('toCatalog')}
        </ScopedButton>
        {notice}
      </Wrapper>
    )
  }

  const rows = slugs.map((slug) => ({
    slug,
    item: resolved.items[resolved.renamed[slug] ?? slug],
    gone: !(slug in resolved.renamed) && resolved.missing.has(slug)
  }))

  return (
    <Wrapper variant={variant} className="flex flex-col gap-6">
      {notice}
      {failed && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{t('loadError')}</p>
          <Button type="button" variant="secondary" onClick={retry}>
            {t('retry')}
          </Button>
        </div>
      )}
      <ul
        className={
          variant === 'drawer'
            ? 'grid grid-cols-2 gap-x-3 gap-y-6'
            : 'grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4'
        }
      >
        {rows.map(({ slug, item, gone }) => {
          if (item) return <ProductCard key={slug} item={item} />
          if (!gone) return null
          return (
            <li
              key={slug}
              className="flex flex-col items-start gap-3 self-start rounded-lg bg-secondary/50 p-4"
            >
              <p className="font-medium">{t('gone')}</p>
              <p className="text-sm text-muted">{slug}</p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label={t('removeLabel', { name: slug })}
                onClick={() => remove(slug)}
              >
                {t('remove')}
              </Button>
            </li>
          )
        })}
      </ul>
    </Wrapper>
  )
}
