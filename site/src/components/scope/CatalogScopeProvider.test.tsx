// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CATALOG_SCOPE_KEY } from '@/lib/catalog-scope'
import { CatalogScopeProvider, useCatalogScope } from './CatalogScopeProvider'
import { ScopedButton } from './ScopedButton'

let pathname = '/'
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))

const CODE = 'abcdefgh2345'

function Probe() {
  const { code, ready, href } = useCatalogScope()
  return (
    <p data-testid="probe">
      {String(code)} {String(ready)} {href('/catalogo')}
    </p>
  )
}

// Elemento novo a cada chamada: com o mesmo, o `rerender` não renderiza nada.
const ui = () => (
  <CatalogScopeProvider>
    <Probe />
    <ScopedButton href="/catalogo/anel">Ver</ScopedButton>
  </CatalogScopeProvider>
)
const probe = () => screen.getByTestId('probe').textContent
const link = () =>
  screen.getByRole('link', { name: 'Ver' }).getAttribute('href')

beforeEach(() => window.sessionStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('CatalogScopeProvider', () => {
  it('guarda o código ao entrar em /r/ e o mantém em /sobre', () => {
    pathname = `/r/${CODE}`
    const { rerender } = render(ui())
    expect(probe()).toBe(`${CODE} true /r/${CODE}`)
    expect(window.sessionStorage.getItem(CATALOG_SCOPE_KEY)).toBe(CODE)

    pathname = '/sobre'
    rerender(ui())
    expect(probe()).toBe(`${CODE} true /r/${CODE}`)
    expect(link()).toBe(`/r/${CODE}/anel`)
  })

  it('aba carregada fora do link lê o código da sessão depois de montar', () => {
    window.sessionStorage.setItem(CATALOG_SCOPE_KEY, CODE)
    pathname = '/sobre'
    // no servidor (e na primeira pintura) ainda não se sabe
    expect(renderToString(ui())).toContain('href="/catalogo/anel"')
    render(ui())
    expect(probe()).toBe(`${CODE} true /r/${CODE}`)
  })

  it('no servidor, dentro de /r/, o código já vem do caminho', () => {
    pathname = `/r/${CODE}`
    expect(renderToString(ui())).toContain(`href="/r/${CODE}/anel"`)
  })

  it('valor estranho na sessão é ignorado', () => {
    window.sessionStorage.setItem(CATALOG_SCOPE_KEY, '../admin')
    pathname = '/sobre'
    render(ui())
    expect(probe()).toBe('null true /catalogo')
  })

  it('sessionStorage que lança erro não quebra: dentro de /r/ vale, fora fica geral', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError')
    })

    pathname = `/r/${CODE}`
    const { rerender } = render(ui())
    expect(probe()).toBe(`${CODE} true /r/${CODE}`)

    pathname = '/sobre'
    rerender(ui())
    expect(probe()).toBe('null true /catalogo')
    expect(link()).toBe('/catalogo/anel')
  })
})

describe('link malformado', () => {
  it.each(['/r/abc', `/r/${CODE.slice(0, 8)}/anel`])(
    '%s ignora o código guardado, marca o <html> e não fica pronto',
    (path) => {
      window.sessionStorage.setItem(CATALOG_SCOPE_KEY, CODE)
      pathname = path
      render(
        <CatalogScopeProvider>
          <Probe />
          <ScopedButton href="/catalogo/anel">Ver</ScopedButton>
        </CatalogScopeProvider>
      )
      expect(probe()).toBe('null false /catalogo')
      expect(screen.queryByRole('link', { name: 'Ver' })).toBeNull()
      expect(document.documentElement.hasAttribute('data-catalog-scope')).toBe(
        true
      )
      expect(window.sessionStorage.getItem(CATALOG_SCOPE_KEY)).toBe(CODE)
    }
  )
})

describe('data-catalog-scope no <html>', () => {
  const marked = () =>
    document.documentElement.hasAttribute('data-catalog-scope')

  it('acompanha o escopo', () => {
    pathname = '/sobre'
    const { unmount } = render(ui())
    expect(marked()).toBe(false)
    unmount()
    pathname = `/r/${CODE}`
    render(ui())
    expect(marked()).toBe(true)
  })
})
