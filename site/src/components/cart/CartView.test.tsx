// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { CartProvider } from './CartProvider'
import { CartView } from './CartView'
import { CatalogScopeProvider } from '../scope/CatalogScopeProvider'

const nav = vi.hoisted(() => ({ pathname: '/' }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() })
}))

const item = (slug: string, name: string, price: string) => ({
  slug,
  name,
  price,
  available: true,
  category: { slug: 'c', name: 'Colares' },
  images: [{ url: 'https://exemplo.com/f.webp', alt: '' }]
})
const CATALOG: Record<string, unknown> = {
  'colar-estrela': item('colar-estrela', 'Colar Estrela', '89.90'),
  'anel-lua': item('anel-lua', 'Anel Lua', '50.00')
}

const fetchMock = vi.fn()
const reply = (status: number, body: unknown = null) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body
})

beforeEach(() => {
  window.localStorage.clear()
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (url: string) => {
    const slug = decodeURIComponent(String(url).split('/').pop() as string)
    return slug in CATALOG ? reply(200, CATALOG[slug]) : reply(404)
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const seed = (items: { slug: string; quantity: number }[]) =>
  window.localStorage.setItem('preciosas-cart:v1', JSON.stringify(items))
const stored = () =>
  JSON.parse(window.localStorage.getItem('preciosas-cart:v1') as string)
const renderView = () =>
  renderIntl(
    <CartProvider>
      <CartView />
    </CartProvider>
  )

describe('CartView', () => {
  it('lista itens, altera quantidade e remove', async () => {
    seed([
      { slug: 'colar-estrela', quantity: 1 },
      { slug: 'anel-lua', quantity: 2 }
    ])
    renderView()
    expect(await screen.findByText('Colar Estrela')).toBeTruthy()
    expect(screen.getByText('Anel Lua')).toBeTruthy()
    expect(screen.getByText(/R\$\s*89,90/)).toBeTruthy()
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/backend/public/v1/catalog/colar-estrela'
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Aumentar quantidade de Colar Estrela'
      })
    )
    expect(stored()[0]).toEqual({ slug: 'colar-estrela', quantity: 2 })
    fireEvent.click(
      screen.getByRole('button', { name: 'Diminuir quantidade de Anel Lua' })
    )
    expect(stored()[1]).toEqual({ slug: 'anel-lua', quantity: 1 })

    fireEvent.click(
      screen.getByRole('button', { name: 'Remover Colar Estrela do carrinho' })
    )
    expect(screen.queryByText('Colar Estrela')).toBeNull()
    expect(stored()).toEqual([{ slug: 'anel-lua', quantity: 1 }])
  })

  it('mostra estado vazio com link para o catálogo', async () => {
    renderView()
    expect(await screen.findByText('Seu carrinho está vazio')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Ver o catálogo' }).getAttribute('href')
    ).toBe('/catalogo')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('não mostra total como valor final', async () => {
    seed([{ slug: 'colar-estrela', quantity: 2 }])
    renderView()
    await screen.findByText('Colar Estrela')
    expect(
      screen.getByText('O valor final é confirmado no pedido.')
    ).toBeTruthy()
    expect(screen.queryByText(/^total/i)).toBeNull()
    // Subtotal só aparece rotulado como estimativa (2 x 89,90).
    expect(screen.getByText(/Estimativa:\s*R\$\s*179,80/)).toBeTruthy()
  })

  it('peça que não resolve vira "Peça indisponível" com Remover, sem quebrar a página', async () => {
    seed([
      { slug: 'sumiu', quantity: 1 },
      { slug: 'anel-lua', quantity: 1 }
    ])
    renderView()
    expect(await screen.findByText('Anel Lua')).toBeTruthy()
    expect(screen.getByText('Peça indisponível')).toBeTruthy()
    expect(screen.queryByText(/Estimativa/)).toBeNull()

    const row = screen
      .getByText('Peça indisponível')
      .closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: /Remover/ }))
    await waitFor(() =>
      expect(screen.queryByText('Peça indisponível')).toBeNull()
    )
    expect(stored()).toEqual([{ slug: 'anel-lua', quantity: 1 }])
  })

  it('falha de rede em uma peça não quebra a lista', async () => {
    seed([{ slug: 'anel-lua', quantity: 1 }])
    fetchMock.mockRejectedValue(new TypeError('offline'))
    renderView()
    expect(await screen.findByText('Peça indisponível')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Remover/ }).length).toBe(1)
  })

  it('fechar o pedido troca a lista pelo código e pelo link, sem nenhum valor', async () => {
    window.localStorage.setItem('preciosas_sessao', '1')
    seed([
      { slug: 'colar-estrela', quantity: 1 },
      { slug: 'anel-lua', quantity: 1 }
    ])
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const path = String(url)
      if (path.endsWith('/auth/session')) {
        return { ...reply(200, {}), headers: new Headers() }
      }
      if (path.endsWith('/orders') && init?.method === 'POST') {
        return {
          ...reply(201, {
            code: 'XYZ789',
            waUrl: 'https://wa.me/55?text=XYZ789',
            assignedTo: {}
          }),
          headers: new Headers({ 'content-type': 'application/json' })
        }
      }
      const slug = decodeURIComponent(path.split('/').pop() as string)
      return slug in CATALOG ? reply(200, CATALOG[slug]) : reply(404)
    })
    renderView()
    await screen.findByText('Colar Estrela')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o pedido' }))

    expect(await screen.findByText('XYZ789')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Abrir o WhatsApp' })).toBeTruthy()
    expect(screen.queryByText('Colar Estrela')).toBeNull()
    expect(screen.queryByText('Seu carrinho está vazio')).toBeNull()
    expect(document.body.textContent).not.toMatch(/R\$|Estimativa/)
  })
})

describe('CartView com promoção', () => {
  it('promoção vencida ainda no cache sai das linhas e da estimativa', async () => {
    CATALOG['anel-velho'] = {
      ...item('anel-velho', 'Anel Velho', '100.00'),
      promotion: {
        price: '70.00',
        endsAt: new Date(Date.now() - 1000).toISOString(),
        remaining: 5
      }
    }
    seed([{ slug: 'anel-velho', quantity: 2 }])
    renderView()
    expect(await screen.findByText('Anel Velho')).toBeTruthy()
    expect(await screen.findByText('Estimativa: R$ 200,00')).toBeTruthy()
    expect(screen.queryByText(/\(promoção\)/)).toBeNull()
    expect(screen.queryByText(/preço final é o do pedido/i)).toBeNull()
  })

  it('quantidade acima do que resta mostra duas linhas e total informativo', async () => {
    CATALOG['anel-promo'] = {
      ...item('anel-promo', 'Anel Promo', '100.00'),
      promotion: {
        price: '70.00',
        endsAt: new Date(Date.now() + 3600_000).toISOString(),
        remaining: 5
      }
    }
    seed([{ slug: 'anel-promo', quantity: 7 }])
    renderView()
    expect(await screen.findByText('5 × R$ 70,00 (promoção)')).toBeTruthy()
    expect(screen.getByText('2 × R$ 100,00')).toBeTruthy()
    expect(screen.getByText('Estimativa: R$ 550,00')).toBeTruthy()
    expect(screen.getByText(/preço final é o do pedido/i)).toBeTruthy()
  })
})

describe('CartView com a promoção dividindo a linha da cotação', () => {
  it('3 peças do mesmo modelo (2 promocionais + 1 normal): total e desconto somam todas as linhas', async () => {
    CATALOG['anel-split'] = item('anel-split', 'Anel Split', '100.00')
    seed([{ slug: 'anel-split', quantity: 3 }])
    const quoteLine = (
      quantity: number,
      unitPrice: string,
      promoted: boolean,
      discount: string,
      lineTotal: string
    ) => ({
      slug: 'anel-split',
      name: 'Anel Split',
      quantity,
      unitPrice,
      basePrice: '100.00',
      promoted,
      discount,
      lineTotal
    })
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).endsWith('/cart/quote')) {
        return reply(200, {
          // promoção só com 2 unidades: duas linhas com o mesmo slug
          lines: [
            quoteLine(2, '80.00', true, '8.00', '152.00'),
            quoteLine(1, '100.00', false, '4.00', '96.00')
          ],
          unavailable: [],
          applied: [
            { ruleId: 'r1', code: null, name: 'Regra 5%', discount: '12.00' }
          ],
          hints: [],
          subtotal: '260.00',
          total: '248.00'
        })
      }
      const slug = decodeURIComponent(String(url).split('/').pop() as string)
      return slug in CATALOG ? reply(200, CATALOG[slug]) : reply(404)
    })
    renderView()
    // total da peça = 152 + 96 e desconto = 8 + 4, para as 3 unidades
    const line = await screen.findByText(/Total da peça: R\$\s*248,00/)
    expect(line.textContent).toMatch(/desconto de R\$\s*12,00/)
  })

  it('desconto só na linha normal da divisão também aparece', async () => {
    CATALOG['anel-split2'] = item('anel-split2', 'Anel Split 2', '100.00')
    seed([{ slug: 'anel-split2', quantity: 3 }])
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).endsWith('/cart/quote')) {
        return reply(200, {
          lines: [
            {
              slug: 'anel-split2',
              name: 'Anel Split 2',
              quantity: 2,
              unitPrice: '80.00',
              basePrice: '100.00',
              promoted: true,
              discount: '0.00',
              lineTotal: '160.00'
            },
            {
              slug: 'anel-split2',
              name: 'Anel Split 2',
              quantity: 1,
              unitPrice: '100.00',
              basePrice: '100.00',
              promoted: false,
              discount: '10.00',
              lineTotal: '90.00'
            }
          ],
          unavailable: [],
          applied: [],
          hints: [],
          subtotal: '260.00',
          total: '250.00'
        })
      }
      const slug = decodeURIComponent(String(url).split('/').pop() as string)
      return slug in CATALOG ? reply(200, CATALOG[slug]) : reply(404)
    })
    renderView()
    const line = await screen.findByText(/Total da peça: R\$\s*250,00/)
    expect(line.textContent).toMatch(/desconto de R\$\s*10,00/)
  })
})

describe('carrinho do link', () => {
  const CODE = 'abcdefgh2345'
  const linkCart = `preciosas-cart:v1:r:${CODE}`
  const linkCoupon = `preciosas-cart-coupon:v1:r:${CODE}`
  const tree = () => (
    <CatalogScopeProvider>
      <CartProvider>
        <CartView />
      </CartProvider>
    </CatalogScopeProvider>
  )

  beforeEach(() => {
    window.sessionStorage.clear()
    seed([{ slug: 'colar-estrela', quantity: 1 }])
    nav.pathname = `/r/${CODE}/carrinho`
  })
  afterEach(() => {
    nav.pathname = '/'
    window.sessionStorage.clear()
  })

  const catalogUrl = `/api/backend/public/v1/reseller-catalogs/${CODE}`
  const GONE =
    'Este catálogo não está mais disponível. Fale com quem te enviou.'
  const linkFetch = (status: number) => async (url: string) => {
    if (String(url) === catalogUrl) return reply(status, {})
    if (String(url).endsWith('/cart/quote')) return reply(500)
    return reply(200, item('anel-lua', 'Anel Lua', '50.00'))
  }
  const seedLink = () =>
    window.localStorage.setItem(
      linkCart,
      JSON.stringify([{ slug: 'anel-lua', quantity: 1 }])
    )
  const catalogChecks = () =>
    fetchMock.mock.calls.filter(([url]) => url === catalogUrl)

  it('link desativado: avisa, sem total nem pedido, e guarda o carrinho', async () => {
    seedLink()
    fetchMock.mockImplementation(linkFetch(404))
    renderIntl(tree())
    expect(await screen.findByText(GONE)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Fechar o pedido' })).toBeNull()
    expect(document.body.textContent).not.toMatch(/R\$|Estimativa|Anel Lua/)
    expect(window.localStorage.getItem(linkCart)).toContain('anel-lua')
    expect(catalogChecks()).toHaveLength(1)
  })

  it.each([200, 429, 500])(
    'consulta do link com %i: o carrinho segue normal',
    async (status) => {
      seedLink()
      fetchMock.mockImplementation(linkFetch(status))
      renderIntl(tree())
      expect(await screen.findByText('Anel Lua')).toBeTruthy()
      expect(
        screen.getByRole('button', { name: 'Fechar o pedido' })
      ).toBeTruthy()
      expect(screen.queryByText(GONE)).toBeNull()
      expect(catalogChecks()).toHaveLength(1)
    }
  )

  it('não vê o carrinho nem o cupom gerais, e não grava neles', async () => {
    window.localStorage.setItem('preciosas-cart-coupon:v1', 'GERAL')
    window.localStorage.setItem(
      linkCart,
      JSON.stringify([{ slug: 'anel-lua', quantity: 1 }])
    )
    window.localStorage.setItem(linkCoupon, 'DOLINK')
    fetchMock.mockImplementation(async (url: string) =>
      String(url).endsWith('/cart/quote')
        ? reply(500)
        : reply(200, item('anel-lua', 'Anel Lua', '50.00'))
    )
    renderIntl(tree())
    const name = await screen.findByRole('link', { name: 'Anel Lua' })
    expect(name.getAttribute('href')).toBe(`/r/${CODE}/anel-lua`)
    expect(screen.queryByText('Colar Estrela')).toBeNull()
    expect(screen.getByText('Cupom DOLINK')).toBeTruthy()
    expect(screen.queryByText('Cupom GERAL')).toBeNull()
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      `/api/backend/public/v1/reseller-catalogs/${CODE}/items/anel-lua`
    )

    fireEvent.click(
      screen.getByRole('button', { name: 'Remover Anel Lua do carrinho' })
    )
    expect(window.localStorage.getItem(linkCart)).toBeNull()
    expect(stored()).toEqual([{ slug: 'colar-estrela', quantity: 1 }])
  })

  it('o geral não vê o carrinho do link', async () => {
    nav.pathname = '/'
    window.localStorage.setItem(
      linkCart,
      JSON.stringify([{ slug: 'anel-lua', quantity: 1 }])
    )
    renderIntl(tree())
    expect(await screen.findByText('Colar Estrela')).toBeTruthy()
    expect(screen.queryByText('Anel Lua')).toBeNull()
  })

  it('ao mudar de escopo relê o carrinho e busca a peça de novo', async () => {
    nav.pathname = '/'
    window.localStorage.setItem(
      linkCart,
      JSON.stringify([{ slug: 'colar-estrela', quantity: 1 }])
    )
    const { rerender } = renderIntl(tree())
    await screen.findByText('Colar Estrela')

    nav.pathname = `/r/${CODE}/carrinho`
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/items/')) return reply(404)
      return String(url).includes('/reseller-catalogs/')
        ? reply(200, { resellerName: 'Ana' })
        : reply(500)
    })
    rerender(tree())
    // o que foi resolvido no catálogo geral não vale no link
    expect(await screen.findByText('Peça indisponível')).toBeTruthy()
    expect(screen.queryByText('Colar Estrela')).toBeNull()
  })
})
