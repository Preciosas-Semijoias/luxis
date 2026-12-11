'use client'

import { useTranslations } from 'next-intl'
import { Button } from '../ui/Button'
import type { CartProduct } from './AddToCartDrawer'
import { useCartDrawers } from './CartDrawers'
import { useCart } from './CartProvider'

// "Adicionar ao carrinho" na página da peça (estática/ISR: o estado do
// carrinho só existe no navegador). Abre a mesma gaveta do cartão do catálogo.
export function AddToCartButton({ product }: { product: CartProduct }) {
  const t = useTranslations('Product.addToCart')
  const { items } = useCart()
  const { openAdd } = useCartDrawers()
  const inCart = items.some((item) => item.slug === product.slug)

  if (inCart) {
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <p role="status" className="font-medium text-primary">
          {t('added')}
        </p>
        <Button variant="secondary" size="lg" onClick={() => openAdd(product)}>
          {t('update')}
        </Button>
      </div>
    )
  }
  return (
    <Button size="lg" onClick={() => openAdd(product)}>
      {t('cta')}
    </Button>
  )
}
