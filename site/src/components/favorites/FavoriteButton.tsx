'use client'

import { HeartIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { cn } from '../ui/cn'
import { useFavorites } from './FavoritesProvider'

// Coração do cartão e da página da peça. Fica fora de qualquer <a> (nunca um
// <button> dentro de <a>); alvo de toque de 44 px; preenchido na cor primary
// quando a peça está salva.
export function FavoriteButton({
  slug,
  name,
  className
}: {
  slug: string
  name: string
  className?: string
}) {
  const t = useTranslations('Favorites')
  const { isFavorite, toggle } = useFavorites()
  const saved = isFavorite(slug)

  return (
    <button
      type="button"
      data-general-only
      aria-pressed={saved}
      aria-label={saved ? t('removeLabel', { name }) : t('addLabel', { name })}
      onClick={() => toggle(slug)}
      className={cn(
        'flex min-h-11 min-w-11 items-center justify-center rounded-full text-primary transition-colors hover:text-primary-hover',
        className
      )}
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-background/80 shadow-sm">
        <HeartIcon
          aria-hidden
          className={cn('size-5', saved && 'fill-primary')}
        />
      </span>
    </button>
  )
}
