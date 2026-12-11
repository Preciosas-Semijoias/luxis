// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../account/SessionProvider'
import { CartDrawersProvider } from '../cart/CartDrawers'
import { CartProvider } from '../cart/CartProvider'
import { renderIntl } from '../test-utils'
import { FavoriteButton } from './FavoriteButton'
import { FavoritesLink } from './FavoritesLink'
import { FavoritesProvider } from './FavoritesProvider'

vi.mock('next/navigation', () => ({ usePathname: () => '/' }))
vi.mock('@/lib/account-api', () => ({
  API_BASE: '/api/backend/public/v1',
  checkSession: vi.fn().mockResolvedValue(false),
  setAnonymousFavorite: vi.fn().mockResolvedValue({ ok: true })
}))

beforeEach(() => window.localStorage.clear())
afterEach(cleanup)

const wrap = (ui: React.ReactNode) =>
  renderIntl(
    <SessionProvider>
      <FavoritesProvider>{ui}</FavoritesProvider>
    </SessionProvider>
  )

describe('FavoriteButton', () => {
  it('rótulo, aria-pressed e alvo de 44 px; alterna ao clicar', async () => {
    wrap(<FavoriteButton slug="anel" name="Anel Teste" />)
    const button = await screen.findByRole('button', {
      name: 'Favoritar Anel Teste'
    })
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(button.className).toMatch(/min-h-11/)
    expect(button.className).toMatch(/min-w-11/)
    fireEvent.click(button)
    const pressed = await screen.findByRole('button', {
      name: 'Remover Anel Teste dos favoritos'
    })
    expect(pressed.getAttribute('aria-pressed')).toBe('true')
    expect(pressed.querySelector('svg')?.getAttribute('class')).toMatch(
      /fill-primary/
    )
  })

  it('não fica dentro de um <a>', () => {
    const { container } = wrap(<FavoriteButton slug="a" name="A" />)
    expect(container.querySelector('a button')).toBeNull()
  })
})

describe('FavoritesLink', () => {
  it('abre a gaveta dos favoritos, com contador que some quando 0', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ items: [], missing: [] })
      })
    )
    wrap(
      <CartProvider>
        <CartDrawersProvider>
          <FavoriteButton slug="a" name="A" />
          <FavoritesLink />
        </CartDrawersProvider>
      </CartProvider>
    )
    const link = screen.getByRole('button', { name: 'Favoritos' })
    expect(link.textContent).not.toMatch(/\d/)
    fireEvent.click(await screen.findByRole('button', { name: 'Favoritar A' }))
    const withCount = await screen.findByRole('button', {
      name: 'Favoritos, 1 peça'
    })
    expect(withCount.textContent).toContain('1')
    fireEvent.click(withCount)
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('Seus favoritos')
    expect(
      screen.getByRole('link', { name: 'Abrir página dos favoritos' })
    ).toBeTruthy()
    vi.unstubAllGlobals()
  })

  it('no vazio, "Ver o catálogo" fecha a gaveta mesmo sem mudar de página', async () => {
    wrap(
      <CartProvider>
        <CartDrawersProvider>
          <FavoritesLink />
        </CartDrawersProvider>
      </CartProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Favoritos' }))
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('link', { name: 'Ver o catálogo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
