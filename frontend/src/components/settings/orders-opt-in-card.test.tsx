import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { OrdersOptInCard, OrdersOptInView } from './orders-opt-in-card'

const mutate = vi.fn()
let auth: { user: { id: string; role: string } | null } = { user: null }
let optIn = {
  ordersOptIn: false,
  hasLocation: true,
  isLoading: false,
  isError: false
}

vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: (selector: (s: typeof auth) => unknown) => selector(auth)
}))
vi.mock('@tanstack/react-query', async (orig) => ({
  ...(await orig<typeof import('@tanstack/react-query')>()),
  useQueryClient: () => ({})
}))
vi.mock('@/hooks/use-orders-opt-in', () => ({
  useMyOrdersOptIn: () => optIn,
  useUpdateMyOrdersOptIn: () => ({ mutate, isPending: false })
}))

const labels = {
  title: 'Receber contatos',
  description: 'descricao',
  privacy: 'Seu endereço nunca é mostrado.',
  noLocationTitle: 'Sem localização',
  noLocationBody: 'Você não receberá contatos.',
  loadError: 'Falha ao carregar'
}

describe('OrdersOptInView', () => {
  it('mostra a chave rotulada, a nota de privacidade e dispara onChange', () => {
    const onChange = vi.fn()
    render(
      <OrdersOptInView
        checked={false}
        hasLocation
        labels={labels}
        onChange={onChange}
      />
    )
    const toggle = screen.getByRole('switch', { name: 'Receber contatos' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText(/endereço nunca é mostrado/)).toBeInTheDocument()
    fireEvent.click(toggle)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('avisa quando falta localização', () => {
    render(
      <OrdersOptInView
        checked
        hasLocation={false}
        labels={labels}
        onChange={() => {}}
      />
    )
    expect(screen.getByRole('status')).toHaveTextContent('Sem localização')
  })

  it('sem aviso quando há localização', () => {
    render(
      <OrdersOptInView
        checked
        hasLocation
        labels={labels}
        onChange={() => {}}
      />
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('desabilita a chave enquanto salva e mostra erro de carga', () => {
    const { rerender } = render(
      <OrdersOptInView
        checked={false}
        hasLocation
        pending
        labels={labels}
        onChange={() => {}}
      />
    )
    expect(screen.getByRole('switch')).toBeDisabled()
    rerender(
      <OrdersOptInView
        checked={false}
        hasLocation
        loadFailed
        labels={labels}
        onChange={() => {}}
      />
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Falha ao carregar')
    expect(screen.getByRole('switch')).toBeDisabled()
  })
})

describe('OrdersOptInCard (com i18n pt)', () => {
  beforeEach(() => {
    mutate.mockReset()
    optIn = {
      ordersOptIn: false,
      hasLocation: true,
      isLoading: false,
      isError: false
    }
  })

  const renderCard = async () => {
    const messages = await loadMessages('pt')
    return render(
      <NextIntlClientProvider locale="pt" messages={messages as never}>
        <OrdersOptInCard />
      </NextIntlClientProvider>
    )
  }

  it('não renderiza para quem não é revendedora', async () => {
    auth = { user: { id: 'u1', role: 'ADMIN' } }
    const { container } = await renderCard()
    expect(container).toBeEmptyDOMElement()
  })

  it('revendedora liga a chave e o texto de privacidade em português aparece', async () => {
    auth = { user: { id: 'u1', role: 'RESELLER' } }
    await renderCard()
    expect(
      screen.getByText(/Seu endereço nunca é mostrado/)
    ).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('switch', {
        name: 'Receber contatos de clientes do site'
      })
    )
    expect(mutate).toHaveBeenCalledWith(true)
  })

  it('mostra o aviso de localização ausente', async () => {
    auth = { user: { id: 'u1', role: 'RESELLER' } }
    optIn = { ...optIn, ordersOptIn: true, hasLocation: false }
    await renderCard()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Sem localização cadastrada'
    )
  })
})
