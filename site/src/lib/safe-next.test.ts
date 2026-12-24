import { describe, expect, it } from 'vitest'
import { safeNext } from './safe-next'

describe('safeNext (open redirect)', () => {
  it.each([
    ['/conta', '/conta'],
    ['/catalogo/colar-aurora', '/catalogo/colar-aurora'],
    ['/catalogo/x?a=1#topo', '/catalogo/x?a=1#topo'],
    ['/r/abcdefgh2345/carrinho', '/r/abcdefgh2345/carrinho'],
    [
      '/conta/criar?etapa=perfil&next=%2Fconta',
      '/conta/criar?etapa=perfil&next=%2Fconta'
    ]
  ])('aceita caminho interno %s', (entrada, saida) => {
    expect(safeNext(entrada)).toBe(saida)
  })

  it.each([
    ['//evil.com'],
    ['///evil.com'],
    ['https://evil.com'],
    ['http://localhost:3002/conta'],
    ['javascript:alert(1)'],
    ['evil.com'],
    ['conta'],
    ['/\\evil.com'],
    ['\\\\evil.com'],
    ['/%2f%2fevil.com'],
    ['/%5cevil.com'],
    ['/a\nb'],
    ['/a\tb'],
    ['/%0d%0aSet-Cookie:x'],
    [' /conta'],
    [''],
    ['/api/backend/public/v1/me']
  ])('recusa %j e cai no padrão', (entrada) => {
    expect(safeNext(entrada)).toBe('/conta')
  })

  it('usa o padrão para null, undefined e outro fallback', () => {
    expect(safeNext(null)).toBe('/conta')
    expect(safeNext(undefined, '/')).toBe('/')
    expect(safeNext('//x', '/')).toBe('/')
  })
})
