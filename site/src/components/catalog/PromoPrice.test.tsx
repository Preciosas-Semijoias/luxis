// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { PromoPrice } from './PromoPrice'

vi.mock('next/navigation', () => ({ usePathname: () => '/catalogo' }))
afterEach(cleanup)

const future = new Date(Date.now() + 3 * 3600_000).toISOString()
const promo = (remaining: number | null) => ({
  price: '70.00',
  endsAt: future,
  remaining
})

describe('PromoPrice', () => {
  it('sem promoção mostra só o preço normal', () => {
    renderIntl(<PromoPrice price="100.00" promotion={null} />)
    expect(screen.getByText('R$ 100,00')).toBeTruthy()
    expect(screen.queryByText('Promoção')).toBeNull()
  })

  it('cartão com promoção: só base riscado e promocional, sem selo, prazo nem restam', () => {
    const { container } = renderIntl(
      <PromoPrice price="100.00" promotion={promo(4)} />
    )
    expect(container.querySelector('s')?.textContent).toMatch(/R\$\s100,00/)
    expect(screen.getByText('R$ 70,00')).toBeTruthy()
    expect(screen.queryByText('Promoção')).toBeNull()
    expect(screen.queryByText(/Termina em/)).toBeNull()
    expect(screen.queryByText(/Rest/)).toBeNull()
  })

  it('página com promoção: de riscado, por, selo, prazo e restam', () => {
    const { container } = renderIntl(
      <PromoPrice price="100.00" promotion={promo(4)} size="page" />
    )
    expect(container.querySelector('s')?.textContent).toMatch(/R\$\s100,00/)
    expect(screen.getByText('R$ 70,00')).toBeTruthy()
    expect(screen.getByText('Promoção')).toBeTruthy()
    expect(screen.getByText(/Termina em/)).toBeTruthy()
    expect(screen.getByText(/Restam 4/)).toBeTruthy()
  })

  it('sem limite não mostra "restam"', () => {
    renderIntl(
      <PromoPrice price="100.00" promotion={promo(null)} size="page" />
    )
    expect(screen.queryByText(/Rest/)).toBeNull()
    expect(screen.getByText('R$ 70,00')).toBeTruthy()
  })

  it('esgotada (0) mostra só o preço normal', () => {
    const { container } = renderIntl(
      <PromoPrice price="100.00" promotion={promo(0)} />
    )
    expect(container.querySelector('s')).toBeNull()
    expect(screen.queryByText('R$ 70,00')).toBeNull()
    expect(screen.getByText('R$ 100,00')).toBeTruthy()
  })

  it('vencida volta ao preço normal', () => {
    renderIntl(
      <PromoPrice
        price="100.00"
        promotion={{ ...promo(null), endsAt: '2020-01-01T00:00:00Z' }}
      />
    )
    expect(screen.queryByText('R$ 70,00')).toBeNull()
    expect(screen.getByText('R$ 100,00')).toBeTruthy()
  })
})
