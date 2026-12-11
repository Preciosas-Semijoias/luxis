import { describe, expect, it } from 'vitest'
import { formatPrice } from './price'

// O Intl usa espaco inseparavel entre "R$" e o numero.
const norm = (s: string) => s.replace(/ /g, ' ')

describe('formatPrice', () => {
  it('formata a string decimal em BRL', () => {
    expect(norm(formatPrice('89.90'))).toBe('R$ 89,90')
    expect(norm(formatPrice('1234.5'))).toBe('R$ 1.234,50')
    expect(norm(formatPrice('0'))).toBe('R$ 0,00')
  })
  it('devolve o texto original quando nao e numero', () => {
    expect(formatPrice('abc')).toBe('abc')
  })
})
