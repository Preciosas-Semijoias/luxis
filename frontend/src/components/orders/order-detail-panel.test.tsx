import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery
} from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrderDetailDto } from '@/api/model'
import { TooltipProvider } from '@/components/ui/tooltip'
import { loadMessages } from '@/lib/i18n/load-messages'
import { OrderDetailPanel } from './order-detail-panel'

const { getOrderFn, setAvailabilityFn, updateStatusFn, toastError } =
  vi.hoisted(() => ({
    getOrderFn: vi.fn(),
    setAvailabilityFn: vi.fn(),
    updateStatusFn: vi.fn(),
    toastError: vi.fn()
  }))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: toastError } }))
// Só a chamada de rede é trocada: as opções (chave, otimismo, rollback) são as reais.
vi.mock('@/api/orders/orders', () => ({
  useGetOrder: (
    id: string,
    options: { query: { queryKey: readonly unknown[]; enabled?: boolean } }
  ) => useQuery({ ...options.query, queryFn: () => getOrderFn(id) }),
  useSetOrderItemAvailability: (options: { mutation: object }) =>
    useMutation({ ...options.mutation, mutationFn: setAvailabilityFn }),
  useUpdateOrderStatus: (options: { mutation: object }) =>
    useMutation({ ...options.mutation, mutationFn: updateStatusFn }),
  useGetMyOrders: vi.fn(),
  useGetOrdersPage: vi.fn()
}))
vi.mock('@/api/admins-kpis-orders/admins-kpis-orders', () => ({
  useGetOrderKpiSummary: vi.fn(),
  useGetOrdersByReseller: vi.fn()
}))

const messages = await loadMessages('pt')

const detail = (over: Partial<OrderDetailDto> = {}): OrderDetailDto => ({
  id: 'o1',
  code: 'Q5WPSP',
  status: 'NEW',
  createdAt: '2026-12-05T10:00:00Z',
  migrated: false,
  customer: { id: 'c1', name: 'Maria Souza', phone: '11987654321' },
  assignedTo: 'RESELLER',
  total: '110.00',
  items: [
    {
      id: 'i1',
      productModelId: 'm1',
      name: 'Brinco Lua',
      quantity: 2,
      unitPrice: '30.00',
      discount: '0.00',
      lineTotal: '60.00',
      availability: 'UNKNOWN',
      retiredQuantity: 0,
      basePrice: null,
      promotion: null,
      nearby: []
    },
    {
      id: 'i2',
      productModelId: 'm2',
      name: 'Colar Sol',
      quantity: 1,
      unitPrice: '50.00',
      discount: '0.00',
      lineTotal: '50.00',
      availability: 'UNKNOWN',
      retiredQuantity: 0,
      basePrice: null,
      promotion: null,
      nearby: []
    }
  ],
  appliedRules: [],
  ...over
})

const withItem = (
  order: OrderDetailDto,
  itemId: string,
  patch: Partial<OrderDetailDto['items'][number]>
): OrderDetailDto => ({
  ...order,
  items: order.items.map((item) =>
    item.id === itemId ? { ...item, ...patch } : item
  )
})

function renderPanel(
  props: Partial<React.ComponentProps<typeof OrderDetailPanel>> = {}
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="pt" messages={messages}>
        <TooltipProvider>
          <OrderDetailPanel orderId="o1" onClose={vi.fn()} {...props} />
        </TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
}

const money = (value: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
    .format(value)
    .replace(/\s/g, ' ')

const text = (element: HTMLElement | null) =>
  (element?.textContent ?? '').replace(/\s/g, ' ')

beforeEach(() => {
  vi.clearAllMocks()
  getOrderFn.mockResolvedValue({ status: 200, data: detail() })
})

describe('OrderDetailPanel', () => {
  it('mostra itens com quantidade, preço unitário e subtotal, e o total', async () => {
    renderPanel()
    expect(await screen.findByText('Brinco Lua')).toBeInTheDocument()
    expect(screen.getByText('Colar Sol')).toBeInTheDocument()
    const brinco = screen.getByText('Brinco Lua').closest('li')
    expect(text(brinco)).toContain('2×')
    expect(text(brinco)).toContain(money(30))
    expect(text(brinco)).toContain(money(60))
    const total = screen.getByTestId('order-total')
    expect(text(total)).toContain(money(110))
    expect(screen.getByText('#Q5WPSP')).toBeInTheDocument()
    expect(screen.getByText('Maria Souza')).toBeInTheDocument()
  })

  it('marcar "Não tenho" chama a API e mostra revendedoras próximas do item (nome e unidades, sem telefone nem distância)', async () => {
    // O servidor passa a devolver o item faltante, já com a proximidade.
    const refreshed = {
      status: 200,
      data: withItem(detail(), 'i1', {
        availability: 'MISSING',
        nearby: [{ resellerName: 'Rev Perto', units: 3 }]
      })
    }
    setAvailabilityFn.mockImplementation(async () => {
      getOrderFn.mockResolvedValue(refreshed)
      return refreshed
    })
    renderPanel()
    await screen.findByText('Brinco Lua')
    const item = screen.getByText('Brinco Lua').closest('li') as HTMLElement
    expect(screen.queryByText('Quem tem perto')).toBeNull()
    fireEvent.click(item.querySelector('button[data-availability="MISSING"]')!)
    await waitFor(() =>
      expect(setAvailabilityFn.mock.calls[0]?.[0]).toEqual({
        id: 'o1',
        itemId: 'i1',
        data: { availability: 'MISSING' }
      })
    )
    expect(await screen.findByText('Quem tem perto')).toBeInTheDocument()
    expect(screen.getByText('Rev Perto')).toBeInTheDocument()
    expect(screen.getByText('3 unidades')).toBeInTheDocument()
    expect(item.textContent).not.toMatch(/km|\(\d{2}\)/)
  })

  it('item "Não tenho" sem ninguém por perto mostra o aviso curto', async () => {
    getOrderFn.mockResolvedValue({
      status: 200,
      data: withItem(detail(), 'i1', { availability: 'MISSING', nearby: [] })
    })
    renderPanel()
    expect(
      await screen.findByText('Ninguém por perto com essa peça')
    ).toBeInTheDocument()
  })

  it('item "Tenho" não mostra proximidade', async () => {
    getOrderFn.mockResolvedValue({
      status: 200,
      data: withItem(detail(), 'i1', { availability: 'HAVE' })
    })
    renderPanel()
    await screen.findByText('Brinco Lua')
    expect(screen.queryByText('Quem tem perto')).toBeNull()
    expect(screen.queryByText('Ninguém por perto com essa peça')).toBeNull()
    const item = screen.getByText('Brinco Lua').closest('li') as HTMLElement
    expect(
      item
        .querySelector('button[data-availability="HAVE"]')
        ?.getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('tocar de novo no estado marcado volta para "Não conferido"', async () => {
    getOrderFn.mockResolvedValue({
      status: 200,
      data: withItem(detail(), 'i1', { availability: 'HAVE' })
    })
    setAvailabilityFn.mockResolvedValue({ status: 200, data: detail() })
    renderPanel()
    await screen.findByText('Brinco Lua')
    const item = screen.getByText('Brinco Lua').closest('li') as HTMLElement
    fireEvent.click(item.querySelector('button[data-availability="HAVE"]')!)
    await waitFor(() =>
      expect(setAvailabilityFn.mock.calls[0]?.[0]).toEqual({
        id: 'o1',
        itemId: 'i1',
        data: { availability: 'UNKNOWN' }
      })
    )
  })

  it('erro ao marcar desfaz a marcação e avisa', async () => {
    setAvailabilityFn.mockRejectedValue(new Error('x'))
    renderPanel()
    await screen.findByText('Brinco Lua')
    const item = screen.getByText('Brinco Lua').closest('li') as HTMLElement
    fireEvent.click(item.querySelector('button[data-availability="HAVE"]')!)
    await waitFor(() => expect(toastError).toHaveBeenCalled())
    await waitFor(() =>
      expect(
        screen
          .getByText('Brinco Lua')
          .closest('li')
          ?.querySelector('button[data-availability="HAVE"]')
          ?.getAttribute('aria-pressed')
      ).toBe('false')
    )
  })

  it('Contatado e Perdido seguem as transições válidas e Confirmar só aparece em NOVO ou CONTATADO', async () => {
    const onConfirm = vi.fn()
    const view = async (status: OrderDetailDto['status']) => {
      getOrderFn.mockResolvedValue({ status: 200, data: detail({ status }) })
      const utils = renderPanel({ onConfirm })
      await screen.findByText('Brinco Lua')
      return utils
    }
    const names = () =>
      ['Contatado', 'Perdido', 'Confirmar pedido'].map((name) =>
        screen
          .queryAllByRole('button', { name })
          .some((b) => b.tagName === 'BUTTON')
      )

    let utils = await view('NEW')
    expect(names()).toEqual([true, false, true])
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar pedido' }))
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'o1' })
    )
    utils.unmount()

    utils = await view('CONTACTED')
    expect(names()).toEqual([false, true, true])
    utils.unmount()

    for (const status of ['CONFIRMED', 'LOST', 'EXPIRED'] as const) {
      utils = await view(status)
      expect(names()).toEqual([false, false, false])
      utils.unmount()
    }
  })

  it('sem onConfirm não mostra o botão Confirmar', async () => {
    renderPanel()
    await screen.findByText('Brinco Lua')
    expect(
      screen.queryByRole('button', { name: 'Confirmar pedido' })
    ).toBeNull()
  })

  it('pedido migrado mostra o selo "Pedido antigo"', async () => {
    getOrderFn.mockResolvedValue({
      status: 200,
      data: detail({ migrated: true })
    })
    renderPanel()
    expect(await screen.findByText('Pedido antigo')).toBeInTheDocument()
  })

  it('item de promoção mostra o nome, o base riscado e a outra linha do modelo vira preço normal', async () => {
    const base = detail()
    getOrderFn.mockResolvedValue({
      status: 200,
      data: {
        ...base,
        items: [
          {
            ...base.items[0],
            quantity: 5,
            unitPrice: '16.00',
            basePrice: '24.00',
            lineTotal: '80.00',
            promotion: { name: 'Natal' }
          },
          {
            ...base.items[0],
            id: 'i3',
            quantity: 2,
            unitPrice: '24.00',
            basePrice: '24.00',
            lineTotal: '48.00',
            promotion: null
          },
          base.items[1]
        ]
      }
    })
    renderPanel()
    await screen.findAllByText('Brinco Lua')
    const promo = screen.getByTestId('item-promo')
    expect(text(promo)).toContain('Promoção: Natal')
    expect(promo.querySelector('s')?.textContent?.replace(/\s/g, ' ')).toBe(
      money(24)
    )
    expect(text(screen.getByTestId('item-regular'))).toBe('Preço normal')
    // o Colar Sol, sem par, não ganha etiqueta
    expect(screen.getAllByTestId('item-regular')).toHaveLength(1)
  })

  it('pedido comum não mostra o selo "Pedido antigo"', async () => {
    renderPanel()
    await screen.findByText('Brinco Lua')
    expect(screen.queryByText('Pedido antigo')).toBeNull()
  })

  it('mostra as regras aplicadas (nome, cupom e desconto) e o desconto de cada item', async () => {
    getOrderFn.mockResolvedValue({
      status: 200,
      data: withItem(
        detail({
          total: '100.00',
          appliedRules: [
            { name: 'Natal 10%', code: 'NATAL10', discount: '10.00' },
            { name: 'Leve 3', code: null, discount: '5.00' }
          ]
        }),
        'i1',
        { discount: '8.00', lineTotal: '52.00' }
      )
    })
    renderPanel()
    await screen.findByText('Brinco Lua')
    const rules = screen.getByTestId('applied-rules')
    expect(text(rules)).toContain('Natal 10%')
    expect(text(rules)).toContain('NATAL10')
    expect(text(rules)).toContain(money(10))
    expect(text(rules)).toContain('Leve 3')
    expect(text(rules)).toContain('Automática')
    expect(text(rules)).toContain(money(5))
    const brinco = screen.getByText('Brinco Lua').closest('li')
    expect(text(brinco)).toContain('Desconto de regras')
    expect(text(brinco)).toContain(money(8))
    const colar = screen.getByText('Colar Sol').closest('li')
    expect(text(colar)).not.toContain('Desconto de regras')
  })

  it('sem regras aplicadas a seção não aparece', async () => {
    renderPanel()
    await screen.findByText('Brinco Lua')
    expect(screen.queryByTestId('applied-rules')).toBeNull()
  })
})
