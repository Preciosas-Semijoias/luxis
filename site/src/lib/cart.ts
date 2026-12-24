// Carrinho do navegador: lógica pura (sem React). Guarda só slug e quantidade;
// nome, foto e preço vêm do catálogo público, e o valor final é calculado pelo
// servidor ao confirmar o pedido.
export const CART_STORAGE_KEY = 'preciosas-cart:v1'
export const COUPON_STORAGE_KEY = 'preciosas-cart-coupon:v1'
export const COUPON_MAX_LENGTH = 40
export const CART_MAX_ITEMS = 20
export const CART_MAX_QUANTITY = 20

// No link da revendedora, carrinho e cupom são separados dos gerais.
export function cartStorageKeys(code: string | null) {
  const suffix = code ? `:r:${code}` : ''
  return {
    cart: `${CART_STORAGE_KEY}${suffix}`,
    coupon: `${COUPON_STORAGE_KEY}${suffix}`
  }
}

export type CartItem = { slug: string; quantity: number }

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/
const MAX_SLUG_LENGTH = 200

const isSlug = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= MAX_SLUG_LENGTH &&
  SLUG_PATTERN.test(value)

const clamp = (quantity: number) => Math.min(quantity, CART_MAX_QUANTITY)

// O armazenamento é entrada hostil (outra aba, extensão, edição manual): tudo
// que não for `{ slug válido, quantidade inteira > 0 }` é descartado.
export function parseCart(raw: string | null): CartItem[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  let cart: CartItem[] = []
  for (const entry of data) {
    if (cart.length >= CART_MAX_ITEMS && !isKnown(cart, entry)) continue
    if (typeof entry !== 'object' || entry === null) continue
    const { slug, quantity } = entry as Record<string, unknown>
    if (!isSlug(slug)) continue
    if (
      typeof quantity !== 'number' ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      continue
    }
    cart = addItem(cart, slug, quantity)
  }
  return cart
}

function isKnown(cart: CartItem[], entry: unknown) {
  const slug = (entry as { slug?: unknown } | null)?.slug
  return cart.some((item) => item.slug === slug)
}

// Soma ao item existente (limite 20 por peça); o 21º item distinto é recusado.
export function addItem(
  cart: CartItem[],
  slug: string,
  quantity = 1
): CartItem[] {
  if (!isSlug(slug) || !Number.isInteger(quantity) || quantity <= 0) {
    return cart
  }
  const existing = cart.find((item) => item.slug === slug)
  if (existing) {
    return cart.map((item) =>
      item.slug === slug
        ? { slug, quantity: clamp(item.quantity + quantity) }
        : item
    )
  }
  if (cart.length >= CART_MAX_ITEMS) return cart
  return [...cart, { slug, quantity: clamp(quantity) }]
}

export function setQuantity(
  cart: CartItem[],
  slug: string,
  quantity: number
): CartItem[] {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return removeItem(cart, slug)
  }
  return cart.map((item) =>
    item.slug === slug ? { slug, quantity: clamp(quantity) } : item
  )
}

export function removeItem(cart: CartItem[], slug: string): CartItem[] {
  return cart.filter((item) => item.slug !== slug)
}

export function removeSlugs(cart: CartItem[], slugs: string[]): CartItem[] {
  const drop = new Set(slugs)
  return cart.filter((item) => !drop.has(item.slug))
}

export function cartCount(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.quantity, 0)
}

// Cupom: texto livre digitado pela cliente (sem dado pessoal). Normaliza com
// trim + maiúsculas; vazio ou maior que o limite do servidor vira `null`.
export function normalizeCoupon(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.trim().toUpperCase()
  if (code.length === 0 || code.length > COUPON_MAX_LENGTH) return null
  return code
}

// Dicas em que o servidor diz que o cupom não serve mais (não existe, venceu,
// esgotou ou ainda não começou): o cupom guardado é descartado. As demais
// (não elegível, só primeira compra) podem mudar com o carrinho ou o login.
const DEAD_COUPON_HINTS = new Set([
  'COUPON_UNKNOWN',
  'COUPON_ENDED',
  'COUPON_EXHAUSTED',
  'COUPON_NOT_STARTED'
])
export const isCouponDead = (kind: string) => DEAD_COUPON_HINTS.has(kind)

// Cupom guardado que o servidor não aplicou agora (sem efeito nos itens ou só
// da primeira compra): fica guardado, mas não aparece como ativo.
const INACTIVE_COUPON_HINTS = new Set([
  'COUPON_NOT_ELIGIBLE',
  'COUPON_NOT_FIRST_PURCHASE',
  'MISSING_TOTAL',
  'MISSING_ITEMS'
])
export const isCouponInactive = (kind: string) =>
  INACTIVE_COUPON_HINTS.has(kind)
