'use client'

import { useTranslations } from 'next-intl'
import { useCartDrawers } from './CartDrawers'
import { useCart } from './CartProvider'

// Ícone do carrinho no cabeçalho, com a quantidade de peças (some quando 0).
// Abre a gaveta do carrinho; a página /carrinho segue como link direto.
export function CartLink({ className }: { className?: string }) {
  const t = useTranslations('Nav')
  const { count } = useCart()
  const { openCart } = useCartDrawers()

  return (
    <button
      type="button"
      onClick={openCart}
      aria-label={count > 0 ? t('cartCount', { count }) : t('cart')}
      className={className}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 7h12l-1 12H7L6 7z" />
        <path d="M9 7a3 3 0 0 1 6 0" />
      </svg>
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
