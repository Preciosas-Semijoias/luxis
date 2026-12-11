// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { CartProvider } from './CartProvider'
import { CartView } from './CartView'

let sessionStatus = 'authenticated'
vi.mock('../account/SessionProvider', () => ({
  useSession: () => ({ status: sessionStatus, setStatus: vi.fn() })
}))
vi.mock('next/navigation', () => ({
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
  'colar-estrela': item('colar-estrela', 'Colar Estrela', '100.00')
}

type Hint = {
  kind: string
  code?: string
  missingCents?: number
  missingItems?: number
  message: string
}
const quote = (over: Record<string, unknown> = {}) => ({
  lines: [
    {
      slug: 'colar-estrela',
      name: 'Colar Estrela',
      quantity: 1,
      unitPrice: '100.00',
      basePrice: '100.00',
      promoted: false,
      discount: '0.00',
      lineTotal: '100.00'
    }
  ],
  unavailable: [],
  applied: [],
  hints: [] as Hint[],
  subtotal: '100.00',
  total: '100.00',
  ...over
})
const withCoupon = quote({
  lines: [
    {
      slug: 'colar-estrela',
      name: 'Colar Estrela',
      quantity: 1,
      unitPrice: '100.00',
      basePrice: '100.00',
      promoted: false,
      discount: '10.00',
      lineTotal: '90.00'
    }
  ],
  applied: [
    {
      ruleId: 'r1',
      code: 'TESTE10',
      name: 'Teste Natal 10%',
      discount: '10.00'
    }
  ],
  total: '90.00'
})

const fetchMock = vi.fn()
let quoteReply: (body: { coupon?: string }) => unknown
const reply = (status: number, body: unknown = null) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body
})

beforeEach(() => {
  sessionStatus = 'authenticated'
  window.localStorage.clear()
  fetchMock.mockReset()
  quoteReply = () => reply(200, quote())
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/cart/quote')) {
      return quoteReply(JSON.parse(String(init?.body)))
    }
    const slug = decodeURIComponent(String(url).split('/').pop() as string)
    return slug in CATALOG ? reply(200, CATALOG[slug]) : reply(404)
  })
  vi.stubGlobal('fetch', fetchMock)
  window.localStorage.setItem(
    'preciosas-cart:v1',
    JSON.stringify([{ slug: 'colar-estrela', quantity: 1 }])
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const renderView = () =>
  renderIntl(
    <CartProvider>
      <CartView />
    </CartProvider>
  )
const quoteCalls = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/cart/quote'))
const lastQuoteBody = () => JSON.parse(quoteCalls().at(-1)?.[1].body as string)

const typeCoupon = async (value: string) => {
  fireEvent.click(await screen.findByRole('button', { name: 'Tenho um cupom' }))
  fireEvent.change(screen.getByLabelText('Código do cupom'), {
    target: { value }
  })
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
}

describe('cupom e descontos no carrinho', () => {
  it('mostra o total do servidor e o subtotal', async () => {
    quoteReply = () => reply(200, quote({ subtotal: '100.00', total: '95.50' }))
    renderView()
    expect(await screen.findByText(/R\$\s*95,50/)).toBeTruthy()
    expect(screen.getByText('Total')).toBeTruthy()
    expect(screen.getByText('Subtotal')).toBeTruthy()
    expect(screen.queryByText(/Estimativa/)).toBeNull()
  })

  it('cupom válido: normaliza, envia, mostra regra e desconto e guarda', async () => {
    quoteReply = (body) =>
      reply(200, body.coupon === 'TESTE10' ? withCoupon : quote())
    renderView()
    await screen.findByText('Subtotal')
    await typeCoupon('  teste10 ')
    expect(await screen.findByText('Teste Natal 10%')).toBeTruthy()
    expect(lastQuoteBody().coupon).toBe('TESTE10')
    expect(screen.getByText(/−\s*R\$\s*10,00/)).toBeTruthy()
    // total da peça e total do pedido
    expect(screen.getAllByText(/R\$\s*90,00/).length).toBeGreaterThanOrEqual(2)
    expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBe(
      'TESTE10'
    )
    expect(screen.getByText('Cupom TESTE10')).toBeTruthy()
  })

  it('cupom desconhecido: mostra a mensagem e descarta o cupom guardado', async () => {
    quoteReply = (body) =>
      reply(
        200,
        body.coupon
          ? quote({
              hints: [
                { kind: 'COUPON_UNKNOWN', code: body.coupon, message: 'x' }
              ]
            })
          : quote()
      )
    renderView()
    await screen.findByText('Subtotal')
    await typeCoupon('naoexiste')
    expect(await screen.findByText('Cupom não encontrado.')).toBeTruthy()
    await waitFor(() =>
      expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBeNull()
    )
    expect(screen.queryByText('Cupom NAOEXISTE')).toBeNull()
  })

  it('cupom desconhecido sem sessão (pode ser exclusivo): avisa para entrar e continua guardado', async () => {
    sessionStatus = 'anonymous'
    quoteReply = (body) =>
      reply(
        200,
        quote({
          hints: [{ kind: 'COUPON_UNKNOWN', code: body.coupon, message: 'x' }]
        })
      )
    renderView()
    await screen.findByText('Subtotal')
    await typeCoupon('vip50')
    expect(
      await screen.findByText(
        'Cupom não encontrado. Se for exclusivo, entre na sua conta.'
      )
    ).toBeTruthy()
    expect(screen.queryByText('Cupom VIP50')).toBeNull()
    expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBe(
      'VIP50'
    )
  })

  it('cupom com mínimo não atendido: a falta aparece no campo do cupom (uma vez só), cupom não ativo e guardado', async () => {
    quoteReply = (body) =>
      reply(
        200,
        body.coupon
          ? quote({
              hints: [
                {
                  kind: 'MISSING_TOTAL',
                  code: body.coupon,
                  missingCents: 4000,
                  message: 'Faltam R$ 40,00 para ganhar este desconto.'
                }
              ]
            })
          : quote()
      )
    renderView()
    await screen.findByText('Subtotal')
    await typeCoupon('min')
    expect(
      await screen.findAllByText(
        /Faltam R\$\s*40,00 para ganhar este desconto\./
      )
    ).toHaveLength(1)
    expect(screen.getByText('Cupom MIN (não aplicado)')).toBeTruthy()
    expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBe('MIN')
  })

  it('cupom sem efeito no carrinho (NOT_ELIGIBLE): mensagem, não aparece como ativo e continua guardado', async () => {
    quoteReply = (body) =>
      reply(
        200,
        quote({
          hints: [
            { kind: 'COUPON_NOT_ELIGIBLE', code: body.coupon, message: 'x' }
          ]
        })
      )
    renderView()
    await screen.findByText('Subtotal')
    await typeCoupon('vip')
    expect(
      await screen.findByText('Este cupom não se aplica aos itens do carrinho.')
    ).toBeTruthy()
    expect(screen.queryByText('Cupom VIP')).toBeNull()
    expect(screen.getByText('Cupom VIP (não aplicado)')).toBeTruthy()
    expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBe('VIP')
    // dá para tirar o cupom que não vale
    fireEvent.click(screen.getByRole('button', { name: 'Remover cupom' }))
    await waitFor(() =>
      expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBeNull()
    )
  })

  it('cupom só da primeira compra (anônima): mensagem, não ativo, guardado', async () => {
    quoteReply = (body) =>
      reply(
        200,
        quote({
          hints: [
            {
              kind: 'COUPON_NOT_FIRST_PURCHASE',
              code: body.coupon,
              message: 'x'
            }
          ]
        })
      )
    renderView()
    await screen.findByText('Subtotal')
    await typeCoupon('primeira')
    expect(await screen.findByText(/vale só na primeira compra/)).toBeTruthy()
    expect(screen.queryByText('Cupom PRIMEIRA')).toBeNull()
    expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBe(
      'PRIMEIRA'
    )
  })

  it('remover cupom volta a cotar sem ele e limpa o armazenamento', async () => {
    window.localStorage.setItem('preciosas-cart-coupon:v1', 'TESTE10')
    quoteReply = (body) =>
      reply(200, body.coupon === 'TESTE10' ? withCoupon : quote())
    renderView()
    expect(await screen.findByText('Teste Natal 10%')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remover cupom' }))
    await waitFor(() =>
      expect(screen.queryByText('Teste Natal 10%')).toBeNull()
    )
    expect(lastQuoteBody().coupon).toBeUndefined()
    expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBeNull()
  })

  it('cupom guardado é enviado ao abrir o carrinho', async () => {
    window.localStorage.setItem('preciosas-cart-coupon:v1', 'teste10')
    renderView()
    await waitFor(() => expect(quoteCalls().length).toBeGreaterThan(0))
    expect(lastQuoteBody().coupon).toBe('TESTE10')
  })

  it('nudge "faltam R$ X" quando a regra está perto', async () => {
    quoteReply = () =>
      reply(
        200,
        quote({
          hints: [
            { kind: 'MISSING_TOTAL', missingCents: 4000, message: 'x' },
            { kind: 'MISSING_ITEMS', missingItems: 1, message: 'y' }
          ]
        })
      )
    renderView()
    expect(
      await screen.findByText(/Faltam R\$\s*40,00 para ganhar este desconto\./)
    ).toBeTruthy()
    expect(
      screen.getByText('Falta 1 peça para ganhar este desconto.')
    ).toBeTruthy()
  })

  it('falha de rede: mantém o último valor com aviso de conferência', async () => {
    quoteReply = () => reply(200, quote({ total: '77.00' }))
    renderView()
    expect(await screen.findByText(/R\$\s*77,00/)).toBeTruthy()
    quoteReply = () => {
      throw new TypeError('offline')
    }
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Aumentar quantidade de Colar Estrela'
      })
    )
    expect(await screen.findByText(/valor sujeito a conferência/i)).toBeTruthy()
    expect(screen.getByText(/R\$\s*77,00/)).toBeTruthy()
  })

  it('esmaece os valores enquanto recarrega, sem trocar por carregando', async () => {
    renderView()
    await screen.findByText('Subtotal')
    let open: (value: unknown) => void = () => undefined
    const pending = new Promise((r) => {
      open = r
    })
    quoteReply = () => pending as never
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Aumentar quantidade de Colar Estrela'
      })
    )
    await waitFor(() =>
      expect(
        screen.getByTestId('discount-summary').getAttribute('aria-busy')
      ).toBe('true')
    )
    expect(screen.getByText('Subtotal')).toBeTruthy()
    await waitFor(() => expect(quoteCalls().length).toBeGreaterThan(1))
    await act(async () => open(reply(200, quote({ total: '50.00' }))))
    await waitFor(() =>
      expect(
        screen.getByTestId('discount-summary').getAttribute('aria-busy')
      ).toBe('false')
    )
  })
})
