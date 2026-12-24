'use client'

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'
import {
  addItem,
  type CartItem,
  cartCount,
  cartStorageKeys,
  normalizeCoupon,
  parseCart,
  removeItem,
  removeSlugs,
  setQuantity
} from '@/lib/cart'
import { useCatalogScope } from '../scope/CatalogScopeProvider'

type CartContextValue = {
  items: CartItem[]
  // false até o `localStorage` ser lido no navegador (servidor e primeira
  // pintura saem vazios, sem erro de hidratação).
  ready: boolean
  add: (slug: string, quantity?: number) => void
  setQty: (slug: string, quantity: number) => void
  remove: (slug: string) => void
  removeMany: (slugs: string[]) => void
  clear: () => void
  count: number
  // cupom guardado junto do carrinho (já normalizado) ou null
  coupon: string | null
  setCoupon: (code: string | null) => void
}

const noop = () => undefined
const CartContext = createContext<CartContextValue>({
  items: [],
  ready: false,
  add: noop,
  setQty: noop,
  remove: noop,
  removeMany: noop,
  clear: noop,
  count: 0,
  coupon: null,
  setCoupon: noop
})

function readStorage(key: string): CartItem[] {
  try {
    return parseCart(window.localStorage.getItem(key))
  } catch {
    // Modo privado ou armazenamento bloqueado: carrinho vazio.
    return []
  }
}

function writeStorage(key: string, items: CartItem[]) {
  try {
    if (items.length === 0) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(items))
  } catch {
    // Cota cheia ou bloqueado: o carrinho segue só em memória nesta aba.
  }
}

function readCoupon(key: string): string | null {
  try {
    return normalizeCoupon(window.localStorage.getItem(key))
  } catch {
    return null
  }
}

function writeCoupon(key: string, code: string | null) {
  try {
    if (code === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, code)
  } catch {
    // Armazenamento bloqueado: o cupom vale só nesta aba.
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const scope = useCatalogScope()
  const keys = cartStorageKeys(scope.code)
  const [items, setItems] = useState<CartItem[]>([])
  const [coupon, setCouponState] = useState<string | null>(null)
  // De qual carrinho são `items` e `coupon`: trocando o escopo, o estado antigo
  // não vale até a releitura.
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const ready = scope.ready && loadedKey === keys.cart

  useEffect(() => {
    if (!scope.ready) return
    const load = () => setItems(readStorage(keys.cart))
    const loadCoupon = () => setCouponState(readCoupon(keys.coupon))
    load()
    loadCoupon()
    setLoadedKey(keys.cart)
    // Outras abas: o evento só dispara fora da aba que gravou.
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === keys.cart) load()
      if (event.key === null || event.key === keys.coupon) loadCoupon()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [scope.ready, keys.cart, keys.coupon])

  const update = useCallback(
    (change: (cart: CartItem[]) => CartItem[]) => {
      // Sem saber o escopo, gravaria no carrinho errado.
      if (!scope.ready) return
      // Parte do que está salvo (outra aba pode ter mudado) para não sobrescrever.
      const next = change(readStorage(keys.cart))
      setItems(next)
      writeStorage(keys.cart, next)
    },
    [scope.ready, keys.cart]
  )

  const setCoupon = useCallback(
    (code: string | null) => {
      if (!scope.ready) return
      const next = normalizeCoupon(code)
      setCouponState(next)
      writeCoupon(keys.coupon, next)
    },
    [scope.ready, keys.coupon]
  )

  const value = useMemo<CartContextValue>(
    () => ({
      items: ready ? items : [],
      ready,
      add: (slug, quantity) => update((c) => addItem(c, slug, quantity)),
      setQty: (slug, quantity) => update((c) => setQuantity(c, slug, quantity)),
      remove: (slug) => update((c) => removeItem(c, slug)),
      removeMany: (slugs) => update((c) => removeSlugs(c, slugs)),
      clear: () => {
        update(() => [])
        setCoupon(null)
      },
      count: ready ? cartCount(items) : 0,
      coupon: ready ? coupon : null,
      setCoupon
    }),
    [items, ready, update, coupon, setCoupon]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export const useCart = () => useContext(CartContext)
