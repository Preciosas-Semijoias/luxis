// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CartProvider } from '../cart/CartProvider'
import { renderIntl } from '../test-utils'
import { Header } from './Header'
import { CatalogScopeProvider } from '../scope/CatalogScopeProvider'

const nav = vi.hoisted(() => ({ pathname: '/' }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }))

afterEach(cleanup)

const openButton = () => screen.getByRole('button', { name: 'Abrir menu' })

describe('Header', () => {
  it('lista as cinco entradas de navegacao', () => {
    renderIntl(<Header />)
    for (const name of [
      'Início',
      'Catálogo',
      'Sobre',
      'Seja revendedora',
      'Contato'
    ]) {
      expect(
        screen.getAllByRole('link', { name, hidden: true }).length
      ).toBeGreaterThan(0)
    }
  })

  it('abre a gaveta com aria-expanded, aria-controls e trava a rolagem', () => {
    renderIntl(<Header />)
    const button = openButton()
    const drawerId = button.getAttribute('aria-controls') as string
    expect(button).toHaveProperty('ariaExpanded', 'false')
    expect(document.getElementById(drawerId)).not.toBeNull()
    expect(document.getElementById(drawerId)?.parentElement?.hidden).toBe(true)

    fireEvent.click(button)

    const toggle = screen.getByRole('button', { name: 'Fechar menu' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(drawerId)?.parentElement?.hidden).toBe(false)
    expect(document.body.style.overflow).toBe('hidden')
  })

  // O backdrop-blur do header vira o bloco de referência de filhos `fixed`:
  // dentro dele a gaveta ficava com a altura do cabeçalho.
  it('a gaveta fica fora do <header>', () => {
    renderIntl(<Header />)
    const id = openButton().getAttribute('aria-controls') as string
    expect(document.getElementById(id)?.closest('header')).toBeNull()
  })

  it('Esc fecha, devolve o foco ao botao e libera a rolagem', () => {
    renderIntl(<Header />)
    fireEvent.click(openButton())
    const dialog = screen.getByRole('dialog', { name: 'Menu' })
    // O foco foi para dentro da gaveta.
    expect(dialog.contains(document.activeElement)).toBe(true)

    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' })

    const button = openButton()
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(button)
    expect(document.body.style.overflow).not.toBe('hidden')
  })

  it('prende o foco: Tab no ultimo item volta ao primeiro', () => {
    renderIntl(<Header />)
    fireEvent.click(openButton())
    const dialog = screen.getByRole('dialog', { name: 'Menu' })
    const links = dialog.querySelectorAll('a')
    const last = links[links.length - 1] as HTMLElement
    last.focus()

    fireEvent.keyDown(last, { key: 'Tab' })
    expect(document.activeElement).toBe(links[0])

    fireEvent.keyDown(links[0], { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
  })

  it('fecha ao navegar (mudanca de rota)', () => {
    const { rerender } = renderIntl(<Header />)
    fireEvent.click(openButton())
    expect(
      screen
        .getByRole('button', { name: 'Fechar menu' })
        .getAttribute('aria-expanded')
    ).toBe('true')

    nav.pathname = '/catalogo'
    act(() => {
      rerender(<Header />)
    })
    expect(openButton().getAttribute('aria-expanded')).toBe('false')
    nav.pathname = '/'
  })

  it('mostra o carrinho com a contagem no nome acessível (e sem número vazio)', async () => {
    window.localStorage.clear()
    const { unmount } = renderIntl(<Header />)
    for (const link of screen.getAllByRole('button', { name: 'Carrinho' })) {
      expect(link.textContent).not.toMatch(/\d/)
    }
    unmount()

    window.localStorage.setItem(
      'preciosas-cart:v1',
      JSON.stringify([{ slug: 'a', quantity: 2 }])
    )
    renderIntl(
      <CartProvider>
        <Header />
      </CartProvider>
    )
    expect(
      (await screen.findAllByRole('button', { name: 'Carrinho, 2 peças' }))
        .length
    ).toBeGreaterThan(0)
    window.localStorage.clear()
  })
})

describe('Header no link da revendedora', () => {
  const CODE = 'abcdefgh2345'

  it('link malformado: sem carrinho nem Catálogo no menu', () => {
    window.sessionStorage.setItem('preciosas-catalog-scope:v1', CODE)
    nav.pathname = '/r/abc'
    renderIntl(
      <CatalogScopeProvider>
        <Header />
      </CatalogScopeProvider>
    )
    expect(
      screen.queryAllByRole('button', { name: /Carrinho/, hidden: true })
    ).toHaveLength(0)
    expect(
      screen.queryAllByRole('link', { name: 'Catálogo', hidden: true })
    ).toHaveLength(0)
    nav.pathname = '/'
    window.sessionStorage.clear()
  })

  it('logo, Início e Catálogo levam a /r/<code>; favoritos fica marcado para sumir', () => {
    nav.pathname = `/r/${CODE}`
    renderIntl(
      <CatalogScopeProvider>
        <Header />
      </CatalogScopeProvider>
    )
    const hrefs = (name: string) =>
      screen
        .getAllByRole('link', { name, hidden: true })
        .map((link) => link.getAttribute('href'))
    expect(
      screen
        .getByRole('link', { name: 'Ir para o início' })
        .getAttribute('href')
    ).toBe(`/r/${CODE}`)
    expect(new Set(hrefs('Catálogo'))).toEqual(new Set([`/r/${CODE}`]))
    expect(new Set(hrefs('Início'))).toEqual(new Set([`/r/${CODE}`]))
    expect(new Set(hrefs('Sobre'))).toEqual(new Set(['/sobre']))
    const current = screen
      .getAllByRole('link', { hidden: true })
      .filter((link) => link.getAttribute('aria-current') === 'page')
    expect(new Set(current.map((link) => link.textContent))).toEqual(
      new Set(['Catálogo'])
    )
    for (const button of screen.getAllByRole('button', { name: 'Favoritos' })) {
      expect(button.hasAttribute('data-general-only')).toBe(true)
    }
    nav.pathname = '/'
    window.sessionStorage.clear()
  })
})
