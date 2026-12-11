// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CartDrawersProvider } from '../cart/CartDrawers'
import { CartProvider } from '../cart/CartProvider'
import { SessionProvider } from '../account/SessionProvider'
import { renderIntl } from '../test-utils'
import { FavoritesProvider } from './FavoritesProvider'
import { FavoritesView } from './FavoritesView'

vi.mock('next/navigation', () => ({ usePathname: () => '/favoritos' }))
const api = vi.hoisted(() => ({
  checkSession: vi.fn(),
  setAnonymousFavorite: vi.fn(),
  mergeMyFavorites: vi.fn(),
  listMyFavorites: vi.fn(),
  addMyFavorite: vi.fn(),
  removeMyFavorite: vi.fn()
}))
vi.mock('@/lib/account-api', () => ({
  ...api,
  API_BASE: '/api/backend/public/v1'
}))

const fetchMock = vi.fn()
beforeEach(() => {
  window.localStorage.clear()
  api.checkSession.mockResolvedValue(false)
  api.setAnonymousFavorite.mockResolvedValue({ ok: true })
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const item = (slug: string, name: string) => ({
  slug,
  name,
  price: 50,
  images: [],
  promotion: null
})
const reply = (
  items: unknown[],
  missing: string[],
  renamed: Record<string, string> = {}
) =>
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ items, missing, renamed })
  })

const renderView = () =>
  renderIntl(
    <SessionProvider>
      <FavoritesProvider>
        <CartProvider>
          <CartDrawersProvider>
            <FavoritesView />
          </CartDrawersProvider>
        </CartProvider>
      </FavoritesProvider>
    </SessionProvider>
  )

describe('FavoritesView', () => {
  it('vazio: chamada para o catálogo e aviso de entrar para a anônima', async () => {
    renderView()
    expect(
      await screen.findByText('Você ainda não favoritou nenhuma peça')
    ).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Ver o catálogo' }).getAttribute('href')
    ).toBe('/catalogo')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(
      screen.getByText(/Entre na sua conta para guardar seus favoritos/)
    ).toBeTruthy()
  })

  it('busca by-slugs, mostra cartões e "saiu do catálogo" com remover', async () => {
    window.localStorage.setItem(
      'preciosas.favorites',
      JSON.stringify(['anel', 'velho'])
    )
    reply([item('anel', 'Anel Lindo')], ['velho'])
    renderView()
    expect(await screen.findByText('Anel Lindo')).toBeTruthy()
    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain(
      '/api/backend/public/v1/catalog/by-slugs?slugs=anel%2Cvelho'
    )
    expect(screen.getByText('Esta peça saiu do catálogo')).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: 'Remover velho dos favoritos' })
    )
    await waitFor(() =>
      expect(screen.queryByText('Esta peça saiu do catálogo')).toBeNull()
    )
    expect(
      JSON.parse(window.localStorage.getItem('preciosas.favorites') ?? '')
    ).toEqual(['anel'])
  })

  it('peça renomeada vira cartão normal, troca o slug salvo e o coração acende', async () => {
    window.localStorage.setItem(
      'preciosas.favorites',
      JSON.stringify(['old', 'b'])
    )
    reply([item('new', 'Anel Novo'), item('b', 'Brinco B')], [], {
      old: 'new'
    })
    renderView()
    expect(await screen.findByText('Anel Novo')).toBeTruthy()
    expect(screen.queryByText('Esta peça saiu do catálogo')).toBeNull()
    await waitFor(() =>
      expect(
        JSON.parse(window.localStorage.getItem('preciosas.favorites') ?? '')
      ).toEqual(['new', 'b'])
    )
    expect(
      screen
        .getAllByRole('button', { pressed: true })
        .some((b) => /Anel Novo/.test(b.getAttribute('aria-label') ?? ''))
    ).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falha na busca mostra mensagem e permite tentar de novo', async () => {
    window.localStorage.setItem('preciosas.favorites', JSON.stringify(['anel']))
    fetchMock.mockRejectedValueOnce(new Error('rede'))
    renderView()
    expect(await screen.findByText(/Não foi possível carregar/)).toBeTruthy()
    reply([item('anel', 'Anel Lindo')], [])
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Anel Lindo')).toBeTruthy()
  })

  it('logada não vê o aviso de entrar', async () => {
    api.checkSession.mockResolvedValue(true)
    api.mergeMyFavorites.mockResolvedValue({
      ok: true,
      data: { slugs: [] }
    })
    renderView()
    await screen.findByText('Você ainda não favoritou nenhuma peça')
    expect(screen.queryByText(/Entre na sua conta/)).toBeNull()
  })
})
