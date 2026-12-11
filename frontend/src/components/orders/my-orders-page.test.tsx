import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ResellerOrderDto } from '@/api/model'
import { MyOrdersPage, MyOrdersView } from './my-orders-page'

const useMyOrdersMock = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/use-orders', () => ({
  useMyOrders: useMyOrdersMock,
  useUpdateOrderStatus: () => ({ mutate: vi.fn() })
}))
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }))
vi.mock('@/components/orders/order-detail-panel', () => ({
  OrderDetailPanel: ({ orderId }: { orderId: string }) => (
    <div data-testid="panel">{orderId}</div>
  )
}))

vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string) => key
}))
vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  )
}))

const order = (over: Partial<ResellerOrderDto> = {}): ResellerOrderDto => ({
  id: 'l1',
  code: 'K7M2QX',
  productName: 'Brinco Ouro Pérola',
  itemCount: 1,
  itemsSummary: '1x Brinco Ouro Pérola',
  total: '10.00',
  status: 'NEW',
  createdAt: new Date().toISOString(),
  customer: { name: 'Maria Souza', phone: '11987654321' },
  ...over
})

function view(over: Partial<React.ComponentProps<typeof MyOrdersView>> = {}) {
  const props: React.ComponentProps<typeof MyOrdersView> = {
    orders: [order()],
    total: 1,
    page: 1,
    isLoading: false,
    isError: false,
    filter: 'ALL',
    onFilterChange: vi.fn(),
    onPageChange: vi.fn(),
    onRetry: vi.fn(),
    onChangeStatus: vi.fn(),
    ...over
  }
  return { props, ...render(<MyOrdersView {...props} />) }
}

describe('Meus pedidos', () => {
  it('mostra peça, cliente, telefone formatado e status', () => {
    view()
    expect(screen.getByText('1x Brinco Ouro Pérola')).toBeTruthy()
    expect(screen.getByText('Maria Souza')).toBeTruthy()
    expect(screen.getByText('(11) 98765-4321')).toBeTruthy()
    expect(document.querySelector('[data-status="NEW"]')?.textContent).toBe(
      'NEW'
    )
  })

  it('WhatsApp abre wa.me/55 e Ligar usa tel:', () => {
    view()
    const wa = screen.getByText('whatsapp').closest('a')
    expect(wa?.getAttribute('href')).toBe('https://wa.me/5511987654321')
    expect(wa?.getAttribute('rel')).toContain('noopener')
    const tel = screen.getByText('call').closest('a')
    expect(tel?.getAttribute('href')).toBe('tel:+5511987654321')
  })

  it('sem telefone desabilita WhatsApp e Ligar', () => {
    view({
      orders: [order({ customer: { name: 'Maria', phone: null } })]
    })
    expect(screen.getByText('whatsapp').closest('button')?.disabled).toBe(true)
    expect(screen.getByText('call').closest('button')?.disabled).toBe(true)
  })

  it('NEW oferece só "contatado"', () => {
    const { props } = view()
    expect(screen.queryByText('actions.CONFIRMED')).toBeNull()
    expect(screen.queryByText('actions.LOST')).toBeNull()
    fireEvent.click(screen.getByText('actions.CONTACTED'))
    expect(props.onChangeStatus).toHaveBeenCalledWith('l1', 'CONTACTED')
  })

  it('CONTACTED oferece só "perdi" (a confirmação cria a venda e vem em outra tela)', () => {
    const { props } = view({ orders: [order({ status: 'CONTACTED' })] })
    expect(screen.queryByText('actions.CONTACTED')).toBeNull()
    expect(screen.queryByText('actions.CONFIRMED')).toBeNull()
    fireEvent.click(screen.getByText('actions.LOST'))
    expect(props.onChangeStatus).toHaveBeenCalledWith('l1', 'LOST')
  })

  it.each(['CONFIRMED', 'LOST', 'EXPIRED'] as const)(
    '%s não tem ações de andamento',
    (status) => {
      view({ orders: [order({ status })] })
      expect(screen.queryByText(/^actions\./)).toBeNull()
    }
  )

  it('mostra o que o servidor devolveu, sem refiltrar na tela', () => {
    view({
      orders: [
        order({ id: 'a', itemsSummary: 'Anel A', status: 'NEW' }),
        order({ id: 'b', itemsSummary: 'Colar B', status: 'CONFIRMED' })
      ],
      total: 2,
      filter: 'CONFIRMED'
    })
    expect(screen.getByText('Anel A')).toBeTruthy()
    expect(screen.getByText('Colar B')).toBeTruthy()
  })

  it('o filtro dispara onFilterChange', () => {
    const { props } = view()
    const group = screen.getByRole('group', { name: 'filterLabel' })
    fireEvent.click(within(group).getByText('CONFIRMED'))
    expect(props.onFilterChange).toHaveBeenCalledWith('CONFIRMED')
  })

  it('filtro sem resultados mantém a barra de filtros e mostra aviso próprio', () => {
    view({ filter: 'LOST', orders: [], total: 0 })
    expect(screen.getByText('emptyFilter')).toBeTruthy()
    expect(screen.getByRole('group', { name: 'filterLabel' })).toBeTruthy()
    expect(screen.queryByText('goToSettings')).toBeNull()
  })

  it('estado vazio orienta a ativar o recebimento', () => {
    view({ orders: [], total: 0 })
    expect(screen.getByText('empty')).toBeTruthy()
    expect(
      screen.getByText('goToSettings').closest('a')?.getAttribute('href')
    ).toBe('/my-space/settings')
  })

  it('estado de carga', () => {
    view({ orders: [], total: 0, isLoading: true })
    expect(document.querySelector('[data-slot="list-skeleton"]')).toBeTruthy()
    expect(screen.queryByText('empty')).toBeNull()
  })

  it('estado de erro com tentar de novo', () => {
    const { props } = view({ isError: true })
    expect(screen.getByText('errorTitle')).toBeTruthy()
    fireEvent.click(screen.getByRole('button'))
    expect(props.onRetry).toHaveBeenCalled()
  })

  it('pagina quando há mais de uma página', () => {
    const { props } = view({ total: 45, page: 2 })
    fireEvent.click(screen.getByText('next'))
    fireEvent.click(screen.getByText('previous'))
    expect(props.onPageChange).toHaveBeenNthCalledWith(1, 3)
    expect(props.onPageChange).toHaveBeenNthCalledWith(2, 1)
  })
})

describe('MyOrdersPage: filtro de status vai ao servidor', () => {
  it('pede a página com status e volta para a página 1', () => {
    useMyOrdersMock.mockReturnValue({
      data: { items: [order()], total: 45, page: 1, limit: 20 },
      isLoading: false,
      isError: false,
      refetch: vi.fn()
    })
    render(<MyOrdersPage />)
    expect(useMyOrdersMock).toHaveBeenLastCalledWith({ page: 1, limit: 20 })
    fireEvent.click(screen.getByText('next'))
    expect(useMyOrdersMock).toHaveBeenLastCalledWith({ page: 2, limit: 20 })
    const group = screen.getByRole('group', { name: 'filterLabel' })
    fireEvent.click(within(group).getByText('CONFIRMED'))
    expect(useMyOrdersMock).toHaveBeenLastCalledWith({
      page: 1,
      limit: 20,
      status: 'CONFIRMED'
    })
    fireEvent.click(within(group).getByText('filterAll'))
    expect(useMyOrdersMock).toHaveBeenLastCalledWith({ page: 1, limit: 20 })
  })
})

describe('MyOrdersPage: detalhe do pedido da revendedora', () => {
  it('mostra itens e total no cartão e abre o painel só do pedido dela', () => {
    useMyOrdersMock.mockReturnValue({
      data: {
        items: [
          order({
            id: 'meu',
            itemsSummary: '2x Brinco Lua, 1x Colar Sol',
            itemCount: 2,
            total: '110.00'
          })
        ],
        total: 1,
        page: 1,
        limit: 20
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn()
    })
    render(<MyOrdersPage />)
    expect(screen.getByText('2x Brinco Lua, 1x Colar Sol')).toBeTruthy()
    expect(document.body.textContent?.replace(/\s/g, ' ')).toContain(
      'R$ 110,00'
    )
    expect(screen.queryByTestId('panel')).toBeNull()
    fireEvent.click(screen.getByText('details'))
    expect(screen.getByTestId('panel').textContent).toBe('meu')
  })
})
