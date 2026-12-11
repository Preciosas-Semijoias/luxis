'use client'

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  addItem,
  CART_STORAGE_KEY,
  type CartItem,
  COUPON_STORAGE_KEY,
  cartCount,
  normalizeCoupon,
  parseCart,
  removeItem,
  removeSlugs,
  setQuantity
} from '@/lib/cart'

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

function readStorage(): CartItem[] {
  try {
    return parseCart(window.localStorage.getItem(CART_STORAGE_KEY))
  } catch {
    // Modo privado ou armazenamento bloqueado: carrinho vazio.
    return []
  }
}

function writeStorage(items: CartItem[]) {
  try {
    if (items.length === 0) window.localStorage.removeItem(CART_STORAGE_KEY)
    else window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items))
  } catch {
    // Cota cheia ou bloqueado: o carrinho segue só em memória nesta aba.
  }
}

function readCoupon(): string | null {
  try {
    return normalizeCoupon(window.localStorage.getItem(COUPON_STORAGE_KEY))
  } catch {
    return null
  }
}

function writeCoupon(code: string | null) {
  try {
    if (code === null) window.localStorage.removeItem(COUPON_STORAGE_KEY)
    else window.localStorage.setItem(COUPON_STORAGE_KEY, code)
  } catch {
    // Armazenamento bloqueado: o cupom vale só nesta aba.
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([])
  const [ready, setReady] = useState(false)
  const [coupon, setCouponState] = useState<string | null>(null)
  const latest = useRef<CartItem[]>([])

  useEffect(() => {
    const apply = (next: CartItem[]) => {
      latest.current = next
      setItems(next)
    }
    apply(readStorage())
    setCouponState(readCoupon())
    setReady(true)
    // Outras abas: o evento só dispara fora da aba que gravou.
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === CART_STORAGE_KEY) {
        apply(readStorage())
      }
      if (event.key === null || event.key === COUPON_STORAGE_KEY) {
        setCouponState(readCoupon())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const update = useCallback((change: (cart: CartItem[]) => CartItem[]) => {
    // Parte do que está salvo (outra aba pode ter mudado) para não sobrescrever.
    const next = change(readStorage())
    latest.current = next
    setItems(next)
    writeStorage(next)
  }, [])

  const setCoupon = useCallback((code: string | null) => {
    const next = normalizeCoupon(code)
    setCouponState(next)
    writeCoupon(next)
  }, [])

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      ready,
      add: (slug, quantity) => update((c) => addItem(c, slug, quantity)),
      setQty: (slug, quantity) => update((c) => setQuantity(c, slug, quantity)),
      remove: (slug) => update((c) => removeItem(c, slug)),
      removeMany: (slugs) => update((c) => removeSlugs(c, slugs)),
      clear: () => {
        update(() => [])
        setCoupon(null)
      },
      count: cartCount(items),
      coupon,
      setCoupon
    }),
    [items, ready, update, coupon, setCoupon]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export const useCart = () => useContext(CartContext)
