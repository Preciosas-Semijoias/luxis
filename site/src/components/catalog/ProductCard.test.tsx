// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { PublicCatalogItemDto } from '@/api/model'
import { CartDrawersProvider } from '../cart/CartDrawers'
import { CartProvider } from '../cart/CartProvider'
import { renderIntl } from '../test-utils'
import { ProductCard } from './ProductCard'

import { vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/catalogo' }))

afterEach(cleanup)

const item = {
  slug: 'anel',
  name: 'Anel Teste',
  price: 84.9,
  images: []
} as unknown as PublicCatalogItemDto

const renderCard = () =>
  renderIntl(
    <CartProvider>
      <CartDrawersProvider>
        <ul>
          <ProductCard item={item} />
        </ul>
      </CartDrawersProvider>
    </CartProvider>
  )

describe('ProductCard', () => {
  it('foto e nome levam à peça e o botão Adicionar não fica dentro de um <a>', () => {
    const { container } = renderCard()
    const link = container.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/catalogo/anel')
    expect(link?.textContent).toContain('Anel Teste')
    const add = screen.getByRole('button', {
      name: 'Adicionar Anel Teste ao carrinho'
    })
    expect(add.closest('a')).toBeNull()
    expect(add.className).toMatch(/min-h-11/)
    expect(add.className).toMatch(/min-w-11/)
  })

  it('Adicionar abre a gaveta com a peça e a quantidade 1', () => {
    renderCard()
    fireEvent.click(
      screen.getByRole('button', { name: 'Adicionar Anel Teste ao carrinho' })
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain('Anel Teste')
    expect(dialog.textContent).toMatch(/84,90/)
  })

  it('com promoção mostra o preço base riscado e o promocional, sem prazo nem restam', () => {
    const promoted = {
      ...item,
      price: '100.00',
      promotion: {
        price: '70.00',
        endsAt: new Date(Date.now() + 3600_000).toISOString(),
        remaining: 2
      }
    } as unknown as PublicCatalogItemDto
    const { container } = renderIntl(
      <CartProvider>
        <CartDrawersProvider>
          <ul>
            <ProductCard item={promoted} />
          </ul>
        </CartDrawersProvider>
      </CartProvider>
    )
    expect(container.querySelector('s')?.textContent).toMatch(/R\$\s100,00/)
    expect(screen.getByText('R$ 70,00')).toBeTruthy()
    // Selo, prazo e "restam" ficam só na página da peça.
    expect(screen.queryByText('Promoção')).toBeNull()
    expect(screen.queryByText(/Termina em/)).toBeNull()
    expect(screen.queryByText(/Rest/)).toBeNull()
  })

  it('sem promoção não tem preço riscado nem selo', () => {
    const { container } = renderCard()
    expect(container.querySelector('s')).toBeNull()
    expect(screen.queryByText('Promoção')).toBeNull()
  })

  it('foto principal em 3:4 com foco e a segunda no hover', () => {
    const withPhotos = {
      ...item,
      images: [
        { url: '/a.webp', alt: null, focusX: 20, focusY: 80 },
        { url: '/b.webp', alt: null, focusX: 70, focusY: 40 }
      ]
    } as unknown as PublicCatalogItemDto
    const { container } = renderIntl(
      <CartProvider>
        <CartDrawersProvider>
          <ul>
            <ProductCard item={withPhotos} />
          </ul>
        </CartDrawersProvider>
      </CartProvider>
    )
    expect(container.querySelector('.aspect-\\[3\\/4\\]')).not.toBeNull()
    expect(container.querySelector('.aspect-square')).toBeNull()
    const imgs = container.querySelectorAll('img')
    expect(imgs).toHaveLength(2)
    expect((imgs[0] as HTMLElement).style.objectPosition).toBe('20% 80%')
    expect((imgs[1] as HTMLElement).style.objectPosition).toBe('70% 40%')
  })
})

describe('ProductCard coração', () => {
  it('tem o coração de favoritos fora do link do cartão', () => {
    const { container } = renderCard()
    const heart = screen.getByRole('button', { name: 'Favoritar Anel Teste' })
    expect(heart.closest('a')).toBeNull()
    expect(container.querySelector('a button')).toBeNull()
  })
})
