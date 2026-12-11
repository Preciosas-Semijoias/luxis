'use client'

import { ShoppingCartPlusIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { CartProduct } from './AddToCartDrawer'
import { useCartDrawers } from './CartDrawers'

// "Adicionar" do cartão do catálogo: abre a gaveta de quantidade. Fica fora do
// link do cartão (nunca um <button> dentro de <a>); alvo de toque de 44 px.
export function CardAddButton({
  product,
  className = ''
}: {
  product: CartProduct
  className?: string
}) {
  const t = useTranslations('Product.addToCart')
  const { openAdd } = useCartDrawers()
  return (
    <button
      type="button"
      aria-label={t('cardLabel', { name: product.name })}
      onClick={() => openAdd(product)}
      className={`flex min-h-11 min-w-11 items-center justify-center rounded-md text-primary hover:bg-secondary hover:text-primary-hover ${className}`}
    >
      <ShoppingCartPlusIcon aria-hidden className="h-5 w-5" />
    </button>
  )
}
