'use client'

import { XIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useFavorites } from './FavoritesProvider'

// Aviso discreto e fixo quando o 101º favorito é recusado. Montado uma vez no layout.
export function FavoritesLimitNotice() {
  const t = useTranslations('Favorites')
  const { limitReached, dismissLimit } = useFavorites()
  if (!limitReached) return null
  return (
    <div
      role="alert"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center gap-3 rounded-lg border border-border bg-background px-4 py-3 text-sm shadow-lg"
    >
      <p className="flex-1">{t('limitReached')}</p>
      <button
        type="button"
        aria-label={t('dismissLimit')}
        onClick={dismissLimit}
        className="flex min-h-11 min-w-11 items-center justify-center rounded-full"
      >
        <XIcon aria-hidden className="size-4" />
      </button>
    </div>
  )
}
