import { describe, expect, it } from 'vitest'
import { comboboxFilter } from './combobox'

describe('comboboxFilter', () => {
  it('acha por parte do nome, sem diferenciar maiúsculas nem acentos', () => {
    expect(comboboxFilter('id-1', 'perola', ['Brinco Pérola'])).toBe(1)
    expect(comboboxFilter('id-1', 'PÉROLA', ['Brinco Perola'])).toBe(1)
    expect(comboboxFilter('id-1', 'brin per', ['Brinco Pérola'])).toBe(0)
    expect(comboboxFilter('id-1', 'anel', ['Brinco Pérola'])).toBe(0)
  })

  it('busca vazia mostra tudo', () => {
    expect(comboboxFilter('id-1', '  ', ['Qualquer'])).toBe(1)
  })
})
