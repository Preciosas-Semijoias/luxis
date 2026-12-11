import { Heart } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { favoritesOf, type WithFavorites } from '@/lib/favorites-indicator'
import { cn } from '@/lib/utils'

/**
 * "♥ N" com a soma de favoritos; o `title` e o rótulo de acessibilidade trazem
 * os dois números (logadas e aparelhos anônimos). Só números agregados.
 */
export function FavoritesCount({
  source,
  className
}: {
  source?: WithFavorites
  className?: string
}) {
  const t = useTranslations('Favorites')
  const { logged, anonymous, total } = favoritesOf(source)
  const label = t('breakdown', { logged, anonymous, total })
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex items-center gap-1 tabular-nums',
        total === 0 && 'text-muted-foreground',
        className
      )}
    >
      <Heart
        className={cn('size-3.5', total > 0 && 'fill-current')}
        aria-hidden="true"
      />
      <span aria-hidden="true">{total}</span>
    </span>
  )
}
