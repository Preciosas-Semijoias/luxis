'use client'

import { usePathname } from 'next/navigation'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'
import { AddToCartDrawer, type CartProduct } from './AddToCartDrawer'
import { FavoritesDrawer } from '../favorites/FavoritesDrawer'
import { CartDrawer } from './CartDrawer'

type DrawerState =
  | { kind: 'cart' }
  | { kind: 'favorites' }
  | { kind: 'add'; product: CartProduct }
  | null

type CartDrawersValue = {
  openCart: () => void
  openFavorites: () => void
  openAdd: (product: CartProduct) => void
  close: () => void
}

const noop = () => undefined
const CartDrawersContext = createContext<CartDrawersValue>({
  openCart: noop,
  openFavorites: noop,
  openAdd: noop,
  close: noop
})

// Estado único das gavetas (adicionar, carrinho e favoritos): só uma fica aberta, e
// "Ver carrinho" troca uma pela outra. Vive dentro do CartProvider.
export function CartDrawersProvider({ children }: { children: ReactNode }) {
  const [drawer, setDrawer] = useState<DrawerState>(null)
  const pathname = usePathname()

  // Navegar (links dentro da gaveta) fecha a gaveta: o layout não remonta.
  useEffect(() => {
    setDrawer(null)
  }, [pathname])

  const close = useCallback(() => setDrawer(null), [])
  const value = useMemo<CartDrawersValue>(
    () => ({
      openCart: () => setDrawer({ kind: 'cart' }),
      openFavorites: () => setDrawer({ kind: 'favorites' }),
      openAdd: (product) => setDrawer({ kind: 'add', product }),
      close
    }),
    [close]
  )

  return (
    <CartDrawersContext.Provider value={value}>
      {children}
      {drawer?.kind === 'add' && (
        <AddToCartDrawer
          key={drawer.product.slug}
          product={drawer.product}
          onClose={close}
          onViewCart={value.openCart}
        />
      )}
      {drawer?.kind === 'cart' && <CartDrawer onClose={close} />}
      {drawer?.kind === 'favorites' && <FavoritesDrawer onClose={close} />}
    </CartDrawersContext.Provider>
  )
}

export const useCartDrawers = () => useContext(CartDrawersContext)
