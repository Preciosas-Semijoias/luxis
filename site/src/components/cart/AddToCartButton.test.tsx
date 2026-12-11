// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { AddToCartButton } from './AddToCartButton'
import { CartDrawersProvider } from './CartDrawers'
import { CartProvider } from './CartProvider'

vi.mock('next/navigation', () => ({ usePathname: () => '/catalogo/x' }))

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

const product = {
  slug: 'colar-estrela',
  name: 'Colar Estrela',
  price: 89.9,
  images: []
} as never

const renderButton = () =>
  renderIntl(
    <CartProvider>
      <CartDrawersProvider>
        <AddToCartButton product={product} />
      </CartDrawersProvider>
    </CartProvider>
  )

const dialog = () => screen.queryByRole('dialog')

describe('AddToCartButton', () => {
  it('abre a gaveta em vez de adicionar em silêncio', async () => {
    renderButton()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Adicionar ao carrinho' })
    )
    expect(dialog()).toBeTruthy()
    expect(window.localStorage.getItem('preciosas-cart:v1')).toBeNull()
    fireEvent.click(
      screen
        .getAllByRole('button', { name: 'Adicionar ao carrinho' })
        .at(-1) as HTMLElement
    )
    expect(
      JSON.parse(window.localStorage.getItem('preciosas-cart:v1') as string)
    ).toEqual([{ slug: 'colar-estrela', quantity: 1 }])
  })

  it('peça já no carrinho mostra "No carrinho" e abre a gaveta para atualizar', async () => {
    window.localStorage.setItem(
      'preciosas-cart:v1',
      JSON.stringify([{ slug: 'colar-estrela', quantity: 2 }])
    )
    renderButton()
    expect(await screen.findByText('No carrinho')).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: 'Atualizar quantidade' })
    )
    expect(dialog()).toBeTruthy()
    expect(dialog()?.textContent).toContain('2')
  })
})
