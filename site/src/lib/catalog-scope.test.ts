// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CATALOG_SCOPE_KEY,
  CATALOG_SCOPE_SCRIPT,
  codeFromPath,
  isLinkPath,
  scopedHref
} from './catalog-scope'

const CODE = 'abcdefgh2345'

describe('codeFromPath', () => {
  it.each([
    `/r/${CODE}`,
    `/r/${CODE}/anel`,
    `/r/${CODE}/carrinho`,
    `/pt-BR/r/${CODE}`
  ])('%s', (path) => {
    expect(codeFromPath(path)).toBe(CODE)
  })

  it.each([
    '/',
    '/catalogo',
    '/r',
    '/r/curto',
    `/r/${CODE}x`,
    '/r/ABCDEFGH2345',
    `/sobre/r/${CODE}`
  ])('%s não tem código', (path) => {
    expect(codeFromPath(path)).toBeNull()
  })
})

describe('isLinkPath', () => {
  it('reconhece /r e qualquer caminho sob ele', () => {
    for (const path of [
      '/r',
      '/r/',
      '/pt-BR/r',
      '/r/abc',
      '/pt-BR/r/x/y',
      `/r/${CODE}`
    ]) {
      expect(isLinkPath(path)).toBe(true)
    }
    for (const path of ['/', '/sobre/r/abc', '/regras', '/rx']) {
      expect(isLinkPath(path)).toBe(false)
    }
  })
})

describe('scopedHref', () => {
  it.each([
    ['/', `/r/${CODE}`],
    ['/catalogo', `/r/${CODE}`],
    ['/catalogo?campanha=natal', `/r/${CODE}?campanha=natal`],
    ['/catalogo/anel', `/r/${CODE}/anel`],
    ['/carrinho', `/r/${CODE}/carrinho`],
    // o slug `carrinho` seria a rota do carrinho do link
    ['/catalogo/carrinho', '/catalogo/carrinho'],
    ['/sobre', '/sobre'],
    ['/catalogos', '/catalogos'],
    ['https://www.instagram.com/x/', 'https://www.instagram.com/x/']
  ])('%s -> %s', (from, to) => {
    expect(scopedHref(CODE, from)).toBe(to)
  })

  it('sem código não muda nada', () => {
    expect(scopedHref(null, '/catalogo/anel')).toBe('/catalogo/anel')
    expect(scopedHref(null, '/')).toBe('/')
  })

  it('a chave da sessão é versionada', () => {
    expect(CATALOG_SCOPE_KEY).toBe('preciosas-catalog-scope:v1')
  })
})

describe('CATALOG_SCOPE_SCRIPT (antes da pintura)', () => {
  const marked = () =>
    document.documentElement.hasAttribute('data-catalog-scope')
  const run = (path: string) => {
    window.history.replaceState(null, '', path)
    new Function(CATALOG_SCOPE_SCRIPT)()
  }
  beforeEach(() => {
    window.sessionStorage.clear()
    document.documentElement.removeAttribute('data-catalog-scope')
  })
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })

  it('marca o <html> dentro de /r/ e quando a sessão tem um código', () => {
    run(`/r/${CODE}`)
    expect(marked()).toBe(true)
    document.documentElement.removeAttribute('data-catalog-scope')
    window.sessionStorage.setItem(CATALOG_SCOPE_KEY, CODE)
    run('/sobre')
    expect(marked()).toBe(true)
  })

  it.each(['/r', '/r/', '/r/abc', '/r/abcdefgh234/anel', '/pt-BR/r/abc'])(
    'link malformado (%s) marca o <html>',
    (path) => {
      run(path)
      expect(marked()).toBe(true)
    }
  )

  it('não marca fora do link, nem com valor estranho na sessão', () => {
    run('/sobre')
    expect(marked()).toBe(false)
    window.sessionStorage.setItem(CATALOG_SCOPE_KEY, '../admin')
    run('/sobre')
    expect(marked()).toBe(false)
  })

  it('sessionStorage bloqueado: marca só em /r/, sem erro', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    expect(() => run('/sobre')).not.toThrow()
    expect(marked()).toBe(false)
    run(`/r/${CODE}/carrinho`)
    expect(marked()).toBe(true)
  })
})
