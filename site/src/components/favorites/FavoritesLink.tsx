'use client'

import { HeartIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useCartDrawers } from '../cart/CartDrawers'
import { useFavorites } from './FavoritesProvider'

// Coração do cabeçalho, com a quantidade de peças salvas (some quando 0).
// Abre a gaveta dos favoritos; a página /favoritos segue como link direto.
export function FavoritesLink({ className }: { className?: string }) {
  const t = useTranslations('Nav')
  const { count } = useFavorites()
  const { openFavorites } = useCartDrawers()

  return (
    <button
      type="button"
      data-general-only
      onClick={openFavorites}
      aria-label={count > 0 ? t('favoritesCount', { count }) : t('favorites')}
      className={className}
    >
      <HeartIcon aria-hidden className="size-6" />
      {count > 0 && (
        <span
          aria-hidden="true"
          className="ml-1 inline-flex min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-sm font-semibold leading-6 text-white"
        >
          {count}
        </span>
      )}
    </button>
  )
}
