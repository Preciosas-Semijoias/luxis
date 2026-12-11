// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { CartLink } from './CartLink'
import { CartDrawersProvider } from './CartDrawers'
import { CartProvider } from './CartProvider'

vi.mock('next/navigation', () => ({ usePathname: () => '/' }))

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

const renderLink = () =>
  renderIntl(
    <CartProvider>
      <CartDrawersProvider>
        <CartLink />
      </CartDrawersProvider>
    </CartProvider>
  )

describe('CartLink', () => {
  it('mostra a contagem e some o número quando vazio', async () => {
    const { unmount } = renderLink()
    const empty = screen.getByRole('button', { name: 'Carrinho' })
    expect(empty.textContent).not.toMatch(/\d/)
    unmount()

    window.localStorage.setItem(
      'preciosas-cart:v1',
      JSON.stringify([
        { slug: 'a', quantity: 2 },
        { slug: 'b', quantity: 1 }
      ])
    )
    renderLink()
    const link = await screen.findByRole('button', {
      name: 'Carrinho, 3 peças'
    })
    expect(link.textContent).toContain('3')
  })

  it('sincroniza com outra aba pelo evento storage', async () => {
    renderLink()
    window.localStorage.setItem(
      'preciosas-cart:v1',
      JSON.stringify([{ slug: 'a', quantity: 1 }])
    )
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'preciosas-cart:v1',
        newValue: JSON.stringify([{ slug: 'a', quantity: 1 }])
      })
    )
    expect(
      await screen.findByRole('button', { name: 'Carrinho, 1 peça' })
    ).toBeTruthy()
  })

  it('abre o carrinho em gaveta ao clicar', async () => {
    window.localStorage.clear()
    renderLink()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Carrinho' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Seu carrinho' })).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'Abrir página do carrinho' })
        .getAttribute('href')
    ).toBe('/carrinho')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
