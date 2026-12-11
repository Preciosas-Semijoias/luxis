import { describe, expect, it } from 'vitest'
import {
  applyRenames,
  FAVORITES_MAX,
  parseFavorites,
  removeSlug,
  toggleSlug
} from './favorites'

describe('favorites (lógica pura)', () => {
  it('parse tolerante: JSON inválido, tipo errado e itens ruins viram lista limpa', () => {
    expect(parseFavorites(null)).toEqual([])
    expect(parseFavorites('{nao-json')).toEqual([])
    expect(parseFavorites('{"a":1}')).toEqual([])
    expect(parseFavorites('["a", 3, "", "b", "a"]')).toEqual(['a', 'b'])
  })

  it('parse corta em 100', () => {
    const many = Array.from({ length: 150 }, (_, i) => `p${i}`)
    expect(parseFavorites(JSON.stringify(many))).toHaveLength(FAVORITES_MAX)
  })

  it('toggle adiciona na frente e remove se já existe', () => {
    expect(toggleSlug(['a'], 'b')).toEqual(['b', 'a'])
    expect(toggleSlug(['b', 'a'], 'b')).toEqual(['a'])
  })

  it('toggle recusa o 101º (não descarta o mais antigo)', () => {
    const full = Array.from({ length: FAVORITES_MAX }, (_, i) => `p${i}`)
    expect(toggleSlug(full, 'novo')).toEqual(full)
    expect(toggleSlug(full, 'p0')).toHaveLength(FAVORITES_MAX - 1)
  })

  it('removeSlug é idempotente', () => {
    expect(removeSlug(['a', 'b'], 'a')).toEqual(['b'])
    expect(removeSlug(['b'], 'a')).toEqual(['b'])
  })

  it('applyRenames troca o slug antigo pelo novo, na mesma posição, sem duplicar', () => {
    expect(applyRenames(['a', 'old', 'c'], { old: 'new' })).toEqual([
      'a',
      'new',
      'c'
    ])
    expect(applyRenames(['old', 'a', 'new'], { old: 'new' })).toEqual([
      'new',
      'a'
    ])
    expect(applyRenames(['a'], {})).toEqual(['a'])
    const full = Array.from({ length: FAVORITES_MAX }, (_, i) => `p${i}`)
    expect(applyRenames(full, { p3: 'x' })).toHaveLength(FAVORITES_MAX)
  })
})
