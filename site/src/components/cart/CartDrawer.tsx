'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useCatalogScope } from '../scope/CatalogScopeProvider'
import { Drawer } from '../ui/Drawer'
import { CartView } from './CartView'

// Carrinho em gaveta: o mesmo resumo e o mesmo fechamento do pedido da página
// /carrinho (que continua existindo como link direto).
export function CartDrawer({ onClose }: { onClose: () => void }) {
  const t = useTranslations('Cart')
  const { href } = useCatalogScope()
  return (
    <Drawer open onClose={onClose} title={t('title')}>
      <CartView variant="drawer" />
      <p className="mt-4 text-center">
        <Link
          href={href('/carrinho')}
          onClick={onClose}
          className="inline-flex min-h-11 items-center text-sm text-primary underline"
        >
          {t('openPage')}
        </Link>
      </p>
    </Drawer>
  )
}
