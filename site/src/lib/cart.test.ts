import { describe, expect, it } from 'vitest'
import {
  addItem,
  CART_STORAGE_KEY,
  cartCount,
  cartStorageKeys,
  COUPON_STORAGE_KEY,
  isCouponDead,
  isCouponInactive,
  normalizeCoupon,
  parseCart,
  removeItem,
  removeSlugs,
  setQuantity
} from './cart'

describe('parseCart', () => {
  it('de JSON inválido, de não-lista ou null devolve []', () => {
    expect(parseCart(null)).toEqual([])
    expect(parseCart('{nao e json')).toEqual([])
    expect(parseCart('{"slug":"a","quantity":1}')).toEqual([])
    expect(parseCart('"texto"')).toEqual([])
    expect(parseCart('42')).toEqual([])
  })

  it('descarta itens sem slug, com slug fora do padrão ou quantidade não inteira, e limita quantidade a 20 e itens a 20', () => {
    const raw = JSON.stringify([
      { slug: 'ok-um', quantity: 2 },
      { quantity: 1 },
      { slug: 5, quantity: 1 },
      { slug: 'Maiuscula', quantity: 1 },
      { slug: 'com espaco', quantity: 1 },
      { slug: '../etc', quantity: 1 },
      { slug: '-comeca', quantity: 1 },
      { slug: 'dupla--hifen', quantity: 1 },
      { slug: 'frac', quantity: 1.5 },
      { slug: 'texto', quantity: '2' },
      { slug: 'zero', quantity: 0 },
      { slug: 'negativa', quantity: -3 },
      { slug: 'nula', quantity: null },
      null,
      'solto',
      { slug: 'muita', quantity: 99 }
    ])
    expect(parseCart(raw)).toEqual([
      { slug: 'ok-um', quantity: 2 },
      { slug: 'muita', quantity: 20 }
    ])

    const many = Array.from({ length: 30 }, (_, i) => ({
      slug: `peca-${i}`,
      quantity: 1
    }))
    const parsed = parseCart(JSON.stringify(many))
    expect(parsed).toHaveLength(20)
    expect(parsed[19].slug).toBe('peca-19')
  })

  it('funde slugs repetidos respeitando o limite', () => {
    const raw = JSON.stringify([
      { slug: 'a', quantity: 15 },
      { slug: 'a', quantity: 15 }
    ])
    expect(parseCart(raw)).toEqual([{ slug: 'a', quantity: 20 }])
  })
})

describe('operações', () => {
  it('addItem soma quantidade do mesmo slug e respeita o limite de 20', () => {
    let cart = addItem([], 'anel')
    cart = addItem(cart, 'anel', 2)
    expect(cart).toEqual([{ slug: 'anel', quantity: 3 }])
    expect(addItem(cart, 'anel', 50)).toEqual([{ slug: 'anel', quantity: 20 }])
  })

  it('addItem recusa o 21º item distinto (devolve o carrinho igual)', () => {
    const cart = Array.from({ length: 20 }, (_, i) => ({
      slug: `p-${i}`,
      quantity: 1
    }))
    expect(addItem(cart, 'novo')).toEqual(cart)
    expect(addItem(cart, 'p-0')[0].quantity).toBe(2)
  })

  it('addItem ignora slug inválido', () => {
    expect(addItem([], 'Inválido!')).toEqual([])
  })

  it('setQuantity 0 remove', () => {
    const cart = [
      { slug: 'a', quantity: 2 },
      { slug: 'b', quantity: 1 }
    ]
    expect(setQuantity(cart, 'a', 0)).toEqual([{ slug: 'b', quantity: 1 }])
    expect(setQuantity(cart, 'a', 5)[0].quantity).toBe(5)
    expect(setQuantity(cart, 'a', 99)[0].quantity).toBe(20)
  })

  it('removeItem e removeSlugs removem vários', () => {
    const cart = [
      { slug: 'a', quantity: 1 },
      { slug: 'b', quantity: 1 },
      { slug: 'c', quantity: 1 }
    ]
    expect(removeItem(cart, 'b').map((i) => i.slug)).toEqual(['a', 'c'])
    expect(removeSlugs(cart, ['a', 'c'])).toEqual([{ slug: 'b', quantity: 1 }])
  })

  it('cartCount soma quantidades', () => {
    expect(
      cartCount([
        { slug: 'a', quantity: 2 },
        { slug: 'b', quantity: 3 }
      ])
    ).toBe(5)
    expect(cartCount([])).toBe(0)
  })
})

describe('cupom', () => {
  it('normaliza com trim e maiúsculas; vazio ou longo demais vira null', () => {
    expect(normalizeCoupon('  teste10 ')).toBe('TESTE10')
    expect(normalizeCoupon('   ')).toBeNull()
    expect(normalizeCoupon('a'.repeat(41))).toBeNull()
    expect(normalizeCoupon(42)).toBeNull()
  })

  it('só cupom definitivamente inválido é descartado', () => {
    expect(isCouponDead('COUPON_UNKNOWN')).toBe(true)
    expect(isCouponDead('COUPON_ENDED')).toBe(true)
    expect(isCouponDead('COUPON_NOT_ELIGIBLE')).toBe(false)
    expect(isCouponDead('COUPON_NOT_FIRST_PURCHASE')).toBe(false)
  })

  it('cupom sem efeito ou só da primeira compra fica guardado, mas não ativo', () => {
    expect(isCouponInactive('COUPON_NOT_ELIGIBLE')).toBe(true)
    expect(isCouponInactive('COUPON_NOT_FIRST_PURCHASE')).toBe(true)
    expect(isCouponInactive('COUPON_UNKNOWN')).toBe(false)
    expect(isCouponInactive('MISSING_TOTAL')).toBe(true)
  })
})

describe('cartStorageKeys', () => {
  it('sem código usa as chaves gerais; no link, chaves com sufixo', () => {
    expect(cartStorageKeys(null)).toEqual({
      cart: CART_STORAGE_KEY,
      coupon: COUPON_STORAGE_KEY
    })
    expect(cartStorageKeys('abcdefgh2345')).toEqual({
      cart: 'preciosas-cart:v1:r:abcdefgh2345',
      coupon: 'preciosas-cart-coupon:v1:r:abcdefgh2345'
    })
  })
})
