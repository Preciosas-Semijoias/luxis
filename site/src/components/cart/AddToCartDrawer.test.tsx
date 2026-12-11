// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { AddToCartDrawer } from './AddToCartDrawer'
import { CartProvider } from './CartProvider'

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

const product = {
  slug: 'colar-estrela',
  name: 'Colar Estrela',
  price: 89.9,
  images: []
} as never

const stored = () =>
  JSON.parse(window.localStorage.getItem('preciosas-cart:v1') as string)

const renderDrawer = (
  props: { onClose?: () => void; onViewCart?: () => void } = {}
) =>
  renderIntl(
    <CartProvider>
      <AddToCartDrawer
        product={product}
        onClose={props.onClose ?? vi.fn()}
        onViewCart={props.onViewCart ?? vi.fn()}
      />
    </CartProvider>
  )

const plus = () => screen.getByRole('button', { name: 'Aumentar quantidade' })
const minus = () => screen.getByRole('button', { name: 'Diminuir quantidade' })
const group = () => screen.getByRole('group', { name: 'Quantidade' })

describe('AddToCartDrawer', () => {
  it('mostra foto/nome/preço e adiciona a quantidade escolhida', () => {
    renderDrawer()
    expect(screen.getByText('Colar Estrela')).toBeTruthy()
    expect(screen.getByText(/89,90/)).toBeTruthy()
    fireEvent.click(plus())
    fireEvent.click(plus())
    expect(group().textContent).toContain('3')
    fireEvent.click(
      screen.getByRole('button', { name: 'Adicionar ao carrinho' })
    )
    expect(stored()).toEqual([{ slug: 'colar-estrela', quantity: 3 }])
    expect(screen.getByRole('status').textContent).toBe(
      'Peça adicionada ao carrinho'
    )
  })

  it('respeita os limites 1 e 20', () => {
    renderDrawer()
    expect((minus() as HTMLButtonElement).disabled).toBe(true)
    for (let i = 0; i < 30; i++) fireEvent.click(plus())
    expect(group().textContent).toContain('20')
    expect((plus() as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Máximo de 20 unidades por peça.')).toBeTruthy()
  })

  it('depois de adicionar, Ver carrinho e Continuar vendo chamam os callbacks', () => {
    const onClose = vi.fn()
    const onViewCart = vi.fn()
    renderDrawer({ onClose, onViewCart })
    fireEvent.click(
      screen.getByRole('button', { name: 'Adicionar ao carrinho' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ver carrinho' }))
    expect(onViewCart).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Continuar vendo' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('peça já no carrinho: começa na quantidade atual e atualiza (sem somar)', async () => {
    window.localStorage.setItem(
      'preciosas-cart:v1',
      JSON.stringify([{ slug: 'colar-estrela', quantity: 4 }])
    )
    renderDrawer()
    // o carrinho carrega do localStorage depois da primeira pintura
    const update = await screen.findByRole('button', {
      name: 'Atualizar quantidade'
    })
    expect(group().textContent).toContain('4')
    fireEvent.click(minus())
    fireEvent.click(update)
    expect(stored()).toEqual([{ slug: 'colar-estrela', quantity: 3 }])
    expect(screen.getByRole('status').textContent).toBe('Quantidade atualizada')
  })

  it('carrinho cheio recusa o 21º item distinto e avisa', () => {
    window.localStorage.setItem(
      'preciosas-cart:v1',
      JSON.stringify(
        Array.from({ length: 20 }, (_, i) => ({ slug: `p-${i}`, quantity: 1 }))
      )
    )
    renderDrawer()
    fireEvent.click(
      screen.getByRole('button', { name: 'Adicionar ao carrinho' })
    )
    expect(screen.getByRole('alert').textContent).toContain('cheio')
    expect(stored()).toHaveLength(20)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
