import { describe, expect, it } from 'vitest'
import {
  customerFromSearch,
  isCategoryName,
  isModelName,
  toModelName,
  isPersonName,
  toCategoryName,
  toPersonName
} from './name-rules'

describe('nomes aceitos pelo servidor', () => {
  it.each([
    ['colares', 'Colares'],
    ['COLARES', 'Colares'],
    [' colares  de prata ', 'Colares De Prata'],
    ['óculos', 'Óculos'],
    ['Brincos', 'Brincos']
  ])('categoria %s vira %s', (typed, expected) => {
    expect(toCategoryName(typed)).toBe(expected)
    expect(isCategoryName(expected)).toBe(true)
  })

  it.each(['Brincos 2', 'A', 'Pulseiras/Anéis'])(
    'categoria %s continua inválida',
    (typed) => expect(isCategoryName(toCategoryName(typed))).toBe(false)
  )

  it.each([
    ['maria silva', 'Maria Silva'],
    ['MARIA DE SOUZA', 'Maria de Souza'],
    ['ana-paula', 'Ana-Paula'],
    ['José da Costa', 'José da Costa']
  ])('pessoa %s vira %s', (typed, expected) => {
    expect(toPersonName(typed)).toBe(expected)
    expect(isPersonName(expected)).toBe(true)
  })

  it('busca por telefone preenche o telefone, não o nome', () => {
    expect(customerFromSearch('(11) 98765-4321')).toEqual({
      name: '',
      phone: '(11) 98765-4321'
    })
    expect(customerFromSearch('maria silva')).toEqual({
      name: 'Maria Silva',
      phone: ''
    })
    expect(customerFromSearch('')).toEqual({ name: '', phone: '' })
  })
})

describe('nome de modelo', () => {
  it('aceita o que o servidor aceita', () => {
    for (const name of ['Anel Lua', 'Colar 18k', 'Brinco Meia-Lua de Ouro'])
      expect(isModelName(name)).toBe(true)
    for (const name of ['', 'Anel 3,5mm', 'Brinco (par)', "Pingente D'Ouro"])
      expect(isModelName(name)).toBe(false)
  })

  it('tira os espaços sobrando', () => {
    expect(toModelName('  Anel   Lua ')).toBe('Anel Lua')
  })
})
