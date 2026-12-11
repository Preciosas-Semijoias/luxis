import { describe, expect, it } from 'vitest'
import { isPromotionLive, priceLines, splitLines } from './promotion'

describe('splitLines', () => {
  it('7 com 5 restando divide em 5 promocionais e 2 normais', () => {
    expect(splitLines(7, 5)).toEqual({ promo: 5, regular: 2 })
  })
  it('sem limite tudo é promocional', () => {
    expect(splitLines(7, null)).toEqual({ promo: 7, regular: 0 })
  })
  it('0 restando tudo é normal', () => {
    expect(splitLines(3, 0)).toEqual({ promo: 0, regular: 3 })
  })
  it('quantidade dentro do que resta fica toda promocional', () => {
    expect(splitLines(2, 5)).toEqual({ promo: 2, regular: 0 })
  })
})

describe('isPromotionLive / priceLines', () => {
  const promo = { price: '70.00', endsAt: '2030-01-01T00:00:00Z', remaining: 5 }
  it('esgotada ou vencida não vale', () => {
    expect(isPromotionLive({ ...promo, remaining: 0 })).toBe(false)
    expect(isPromotionLive(promo, Date.parse('2031-01-01'))).toBe(false)
    expect(isPromotionLive(null)).toBe(false)
    expect(isPromotionLive({ ...promo, remaining: null })).toBe(true)
  })
  it('calcula duas linhas e o total', () => {
    const l = priceLines('100.00', promo, 7)
    expect(l.promo).toEqual({ quantity: 5, unit: '70.00' })
    expect(l.regular).toEqual({ quantity: 2, unit: '100.00' })
    expect(l.total).toBe(550)
  })
  it('sem promoção só a linha normal', () => {
    const l = priceLines('100.00', null, 2)
    expect(l.promo).toBeNull()
    expect(l.total).toBe(200)
  })
})
