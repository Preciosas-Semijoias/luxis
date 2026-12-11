'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { Drawer } from '../ui/Drawer'
import { FavoritesView } from './FavoritesView'

// Favoritos em gaveta: a mesma lista da página /favoritos (que continua
// existindo como link direto), como o carrinho.
export function FavoritesDrawer({ onClose }: { onClose: () => void }) {
  const t = useTranslations('Favorites')
  return (
    <Drawer open onClose={onClose} title={t('title')}>
      <FavoritesView variant="drawer" />
      <p className="mt-4 text-center">
        <Link
          href="/favoritos"
          onClick={onClose}
          className="inline-flex min-h-11 items-center text-sm text-primary underline"
        >
          {t('openPage')}
        </Link>
      </p>
    </Drawer>
  )
}
