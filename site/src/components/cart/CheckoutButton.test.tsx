// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { CartProvider, useCart } from './CartProvider'
import { CheckoutButton } from './CheckoutButton'
import { CatalogScopeProvider } from '../scope/CatalogScopeProvider'

const nav = vi.hoisted(() => ({ push: vi.fn() }))
const route = vi.hoisted(() => ({ pathname: '/' }))
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: nav.push, replace: vi.fn() })
}))

const session = vi.hoisted(() => ({
  status: 'authenticated' as 'unknown' | 'anonymous' | 'authenticated',
  setStatus: vi.fn()
}))
vi.mock('../account/SessionProvider', () => ({
  useSession: () => session
}))

const api = vi.hoisted(() => ({
  checkSession: vi.fn(),
  createOrder: vi.fn(),
  markWaOpened: vi.fn()
}))
vi.mock('@/lib/account-api', () => api)

const res = (
  status: number,
  data: unknown = null,
  error: string | null = null,
  network = false
) => ({
  ok: status >= 200 && status < 300,
  status,
  data,
  error,
  network
})

const WA = 'https://wa.me/5511999998888?text=Ola%20ABC123'
const CART = [
  { slug: 'colar-estrela', quantity: 2 },
  { slug: 'anel-lua', quantity: 1 },
  { slug: 'brinco-sol', quantity: 1 }
]
const stored = () =>
  JSON.parse(window.localStorage.getItem('preciosas-cart:v1') ?? '[]')

function Count() {
  const { count } = useCart()
  return <span data-testid="count">{count}</span>
}
const renderCheckout = (items = CART) => {
  if (items.length) {
    window.localStorage.setItem('preciosas-cart:v1', JSON.stringify(items))
  }
  return renderIntl(
    <CartProvider>
      <CheckoutButton />
      <Count />
    </CartProvider>
  )
}
const closeOrder = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Fechar o pedido' }))

beforeEach(() => {
  window.localStorage.clear()
  for (const fn of Object.values(api)) fn.mockReset()
  api.markWaOpened.mockResolvedValue(res(204))
  nav.push.mockReset()
  session.status = 'authenticated'
  session.setStatus.mockReset()
})
afterEach(cleanup)

describe('CheckoutButton (fechar o carrinho)', () => {
  it('sem sessão manda para /conta/entrar?next=/carrinho e não cria pedido', async () => {
    session.status = 'anonymous'
    renderCheckout()
    closeOrder()
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith('/conta/entrar?next=%2Fcarrinho')
    )
    expect(api.createOrder).not.toHaveBeenCalled()
    expect(stored()).toHaveLength(3)
  })

  it('estado ainda desconhecido: confere a sessão no clique', async () => {
    session.status = 'unknown'
    api.checkSession.mockResolvedValue(false)
    renderCheckout()
    closeOrder()
    await waitFor(() => expect(nav.push).toHaveBeenCalled())
    expect(api.checkSession).toHaveBeenCalled()
    expect(session.setStatus).toHaveBeenCalledWith('anonymous')
  })

  it('perfil incompleto manda para /conta/criar?etapa=perfil&next=/carrinho', async () => {
    api.createOrder.mockResolvedValue(res(409, null, 'PROFILE_INCOMPLETE'))
    renderCheckout()
    closeOrder()
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith(
        '/conta/criar?etapa=perfil&next=%2Fcarrinho'
      )
    )
    expect(stored()).toHaveLength(3)
  })

  it('401 volta ao login e mantém o carrinho', async () => {
    api.createOrder.mockResolvedValue(res(401))
    renderCheckout()
    closeOrder()
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith('/conta/entrar?next=%2Fcarrinho')
    )
    expect(session.setStatus).toHaveBeenCalledWith('anonymous')
    expect(stored()).toHaveLength(3)
  })

  it('sucesso limpa o carrinho e mostra o código e o link "Abrir o WhatsApp"', async () => {
    api.createOrder.mockResolvedValue(
      res(201, { code: 'ABC123', waUrl: WA, assignedTo: { type: 'ADMIN' } })
    )
    renderCheckout()
    closeOrder()

    expect((await screen.findByRole('status')).textContent).toBe(
      'Pedido enviado: código ABC123'
    )
    expect(stored()).toEqual([])
    expect(screen.getByTestId('count').textContent).toBe('0')

    const link = screen.getByRole('link', { name: 'Abrir o WhatsApp' })
    expect(link.getAttribute('href')).toBe(WA)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
    expect(document.body.textContent).not.toMatch(/R\$/)
  })

  it('o corpo enviado tem só slug e quantidade (nenhum preço)', async () => {
    api.createOrder.mockResolvedValue(
      res(201, { code: 'A', waUrl: WA, assignedTo: {} })
    )
    renderCheckout()
    closeOrder()
    await screen.findByRole('link', { name: 'Abrir o WhatsApp' })

    expect(api.createOrder).toHaveBeenCalledWith({ items: CART })
    const sent = api.createOrder.mock.calls[0][0]
    for (const item of sent.items) {
      expect(Object.keys(item).sort()).toEqual(['quantity', 'slug'])
    }
    expect(JSON.stringify(sent)).not.toMatch(/price|preco|preço|total/i)
  })

  it('tocar em "Abrir o WhatsApp" chama wa-opened uma vez', async () => {
    api.createOrder.mockResolvedValue(
      res(201, { code: 'ABC123', waUrl: WA, assignedTo: {} })
    )
    renderCheckout()
    closeOrder()
    const link = await screen.findByRole('link', { name: 'Abrir o WhatsApp' })
    // wa-opened só quando a cliente realmente abre o WhatsApp.
    expect(api.markWaOpened).not.toHaveBeenCalled()
    fireEvent.click(link)
    expect(api.markWaOpened).toHaveBeenCalledTimes(1)
    expect(api.markWaOpened).toHaveBeenCalledWith('ABC123')
  })

  it('mostra carregamento enquanto o pedido é criado', async () => {
    let finish: (value: unknown) => void = () => undefined
    api.createOrder.mockReturnValue(
      new Promise((resolve) => (finish = resolve))
    )
    renderCheckout()
    closeOrder()
    const busy = await screen.findByRole('button', { name: /Enviando/ })
    expect((busy as HTMLButtonElement).disabled).toBe(true)
    finish(res(201, { code: 'A', waUrl: WA, assignedTo: {} }))
    await screen.findByRole('link', { name: 'Abrir o WhatsApp' })
  })

  it('409 ITEMS_UNAVAILABLE remove do carrinho só os slugs listados, mantém os demais e mostra o aviso', async () => {
    api.createOrder.mockResolvedValue(
      res(
        409,
        {
          error: 'ITEMS_UNAVAILABLE',
          message: 'x',
          unavailableSlugs: ['anel-lua', 'brinco-sol']
        },
        'ITEMS_UNAVAILABLE'
      )
    )
    renderCheckout()
    closeOrder()

    expect((await screen.findByRole('alert')).textContent).toMatch(
      /não estão mais disponíveis.*feche o pedido de novo/i
    )
    expect(stored()).toEqual([{ slug: 'colar-estrela', quantity: 2 }])
    expect(screen.queryByRole('link', { name: 'Abrir o WhatsApp' })).toBeNull()
    expect(
      (
        screen.getByRole('button', {
          name: 'Fechar o pedido'
        }) as HTMLButtonElement
      ).disabled
    ).toBe(false)
  })

  it.each([
    [res(404), /não está mais disponível/],
    [res(429), /Muitas tentativas/],
    [res(0, null, null, true), /Sem conexão/],
    [res(500), /Não foi possível enviar/]
  ])(
    'erro %# mostra a mensagem certa, mantém o carrinho e permite tentar de novo',
    async (result, text) => {
      api.createOrder.mockResolvedValue(result)
      renderCheckout()
      closeOrder()

      expect((await screen.findByRole('alert')).textContent).toMatch(text)
      expect(stored()).toHaveLength(3)
      expect(
        (
          screen.getByRole('button', {
            name: 'Fechar o pedido'
          }) as HTMLButtonElement
        ).disabled
      ).toBe(false)
    }
  )

  it('carrinho vazio deixa o botão desabilitado', async () => {
    renderCheckout([])
    const button = (await screen.findByRole('button')) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    expect(api.createOrder).not.toHaveBeenCalled()
  })
})

describe('CheckoutButton com cupom', () => {
  it('envia o cupom guardado no pedido', async () => {
    window.localStorage.setItem('preciosas-cart-coupon:v1', 'TESTE10')
    api.createOrder.mockResolvedValue(
      res(201, { code: 'ABC123', waUrl: WA, assignedTo: { type: 'ADMIN' } })
    )
    renderCheckout()
    closeOrder()
    await waitFor(() => expect(api.createOrder).toHaveBeenCalled())
    expect(api.createOrder.mock.calls[0][0].coupon).toBe('TESTE10')
  })

  it('409 COUPON_NOT_APPLIED mostra a mensagem, não abre o WhatsApp e mantém o carrinho', async () => {
    window.localStorage.setItem('preciosas-cart-coupon:v1', 'VIP')
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    api.createOrder.mockResolvedValue(
      res(
        409,
        {
          hint: {
            kind: 'COUPON_NOT_ELIGIBLE',
            code: 'VIP',
            message: 'texto do servidor'
          }
        },
        'COUPON_NOT_APPLIED'
      )
    )
    renderCheckout()
    closeOrder()
    expect(
      await screen.findByText('Este cupom não se aplica aos itens do carrinho.')
    ).toBeTruthy()
    expect(open).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: 'Abrir o WhatsApp' })).toBeNull()
    expect(stored()).toHaveLength(3)
    open.mockRestore()
  })

  it('409 de cupom com mínimo não atendido mostra a falta do servidor e mantém o cupom', async () => {
    window.localStorage.setItem('preciosas-cart-coupon:v1', 'MIN')
    api.createOrder.mockResolvedValue(
      res(
        409,
        {
          hint: {
            kind: 'MISSING_TOTAL',
            code: 'MIN',
            message: 'Faltam R$ 40,00 para ganhar este desconto.'
          }
        },
        'COUPON_NOT_APPLIED'
      )
    )
    renderCheckout()
    closeOrder()
    expect(
      await screen.findByText('Faltam R$ 40,00 para ganhar este desconto.')
    ).toBeTruthy()
    expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBe('MIN')
  })

  it('409 com cupom inexistente descarta o cupom e mantém o carrinho', async () => {
    window.localStorage.setItem('preciosas-cart-coupon:v1', 'XYZ')
    api.createOrder.mockResolvedValue(
      res(
        409,
        { hint: { kind: 'COUPON_UNKNOWN', code: 'XYZ', message: 'x' } },
        'COUPON_NOT_APPLIED'
      )
    )
    renderCheckout()
    closeOrder()
    expect(await screen.findByText('Cupom não encontrado.')).toBeTruthy()
    expect(window.localStorage.getItem('preciosas-cart-coupon:v1')).toBeNull()
    expect(stored()).toHaveLength(3)
  })
})

describe('CheckoutButton no link da revendedora', () => {
  const CODE = 'abcdefgh2345'
  const key = `preciosas-cart:v1:r:${CODE}`
  const NEXT = `%2Fr%2F${CODE}%2Fcarrinho`
  const linkStored = () => JSON.parse(window.localStorage.getItem(key) ?? '[]')
  const renderLink = () => {
    window.localStorage.setItem(key, JSON.stringify(CART))
    return renderIntl(
      <CatalogScopeProvider>
        <CartProvider>
          <CheckoutButton />
        </CartProvider>
      </CatalogScopeProvider>
    )
  }
  beforeEach(() => {
    window.sessionStorage.clear()
    route.pathname = `/r/${CODE}/carrinho`
  })
  afterEach(() => {
    route.pathname = '/'
    window.sessionStorage.clear()
  })

  it('envia catalogCode e limpa só o carrinho do link', async () => {
    window.localStorage.setItem('preciosas-cart:v1', JSON.stringify(CART))
    api.createOrder.mockResolvedValue(
      res(201, { code: 'ABC123', waUrl: WA, assignedTo: {} })
    )
    renderLink()
    closeOrder()
    await screen.findByRole('link', { name: 'Abrir o WhatsApp' })
    expect(api.createOrder).toHaveBeenCalledWith({
      items: CART,
      catalogCode: CODE
    })
    expect(linkStored()).toEqual([])
    expect(stored()).toHaveLength(3)
  })

  it('sem sessão manda para next=/r/<code>/carrinho', async () => {
    session.status = 'anonymous'
    renderLink()
    closeOrder()
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith(`/conta/entrar?next=${NEXT}`)
    )
  })

  it('perfil incompleto também volta ao carrinho do link', async () => {
    api.createOrder.mockResolvedValue(res(409, null, 'PROFILE_INCOMPLETE'))
    renderLink()
    closeOrder()
    await waitFor(() =>
      expect(nav.push).toHaveBeenCalledWith(
        `/conta/criar?etapa=perfil&next=${NEXT}`
      )
    )
  })

  it('CATALOG_UNAVAILABLE mostra o aviso e mantém o carrinho', async () => {
    api.createOrder.mockResolvedValue(res(409, null, 'CATALOG_UNAVAILABLE'))
    renderLink()
    closeOrder()
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Este catálogo não está mais disponível. Fale com quem te enviou.'
    )
    expect(linkStored()).toHaveLength(3)
  })
})
