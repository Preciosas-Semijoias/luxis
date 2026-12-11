// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CartProvider } from '../cart/CartProvider'
import { renderIntl } from '../test-utils'
import { Header } from './Header'

const nav = vi.hoisted(() => ({ pathname: '/' }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }))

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
