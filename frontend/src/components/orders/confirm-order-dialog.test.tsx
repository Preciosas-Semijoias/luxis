import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery
} from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrderConfirmationPreviewDto, OrderDetailDto } from '@/api/model'
import { loadMessages } from '@/lib/i18n/load-messages'
import { ConfirmOrderDialog } from './confirm-order-dialog'

const { previewFn, confirmFn, toastSuccess } = vi.hoisted(() => ({
  previewFn: vi.fn(),
  confirmFn: vi.fn(),
  toastSuccess: vi.fn()
}))

vi.mock('sonner', () => ({
  toast: { success: toastSuccess, error: vi.fn() }
}))
vi.mock('@/api/orders/orders', () => ({
  usePreviewOrderConfirmation: (
    id: string,
    options: { query: { queryKey: readonly unknown[]; enabled?: boolean } }
  ) => useQuery({ ...options.query, queryFn: () => previewFn(id) }),
  useConfirmOrder: (options: { mutation: object }) =>
    useMutation({ ...options.mutation, mutationFn: confirmFn }),
  useGetOrder: vi.fn(),
  useSetOrderItemAvailability: vi.fn(),
  useGetOrdersPage: vi.fn(),
  useGetMyOrders: vi.fn(),
  useUpdateOrderStatus: vi.fn()
}))
vi.mock('@/api/admins-kpis-orders/admins-kpis-orders', () => ({
  useGetOrderKpiSummary: vi.fn(),
  useGetOrdersByReseller: vi.fn()
}))
// Estoque: dois brincos do modelo m1 e dois colares do modelo m2 (+ um brinco a mais).
vi.mock('@/hooks/use-sales', () => ({
  useGetAvailableProductsToSell: () => ({
    isLoading: false,
    data: {
      data: [
        {
          categoryName: 'Joias',
          models: [
            {
              id: 'm1',
              modelName: 'Brinco Lua',
              products: [
                { id: 'p1', serialNumber: 'B-1', salePrice: '35.00' },
                { id: 'p2', serialNumber: 'B-2', salePrice: '35.00' },
                { id: 'p3', serialNumber: 'B-3', salePrice: '35.00' }
              ]
            },
            {
              id: 'm2',
              modelName: 'Colar Sol',
              products: [{ id: 'p4', serialNumber: 'C-1', salePrice: '50.00' }]
            }
          ]
        }
      ]
    }
  })
}))
// O seletor real é uma janela própria (testado à parte): aqui um stub com um botão por peça.
vi.mock('@/components/form/product-picker', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/components/form/product-picker')>()
  return {
    ...actual,
    ProductPicker: ({
      value,
      onChange,
      groups
    }: {
      value: string[]
      onChange: (ids: string[]) => void
      groups: { id: string; items: { id: string; label: string }[] }[]
    }) => (
      <div data-testid={`picker-${groups[0]?.id}`}>
        {groups
          .flatMap((g) => g.items)
          .map((i) => (
            <button
              key={i.id}
              type="button"
              aria-pressed={value.includes(i.id)}
              onClick={() =>
                onChange(
                  value.includes(i.id)
                    ? value.filter((v) => v !== i.id)
                    : [...value, i.id]
                )
              }
            >
              {`peça ${i.label}`}
            </button>
          ))}
      </div>
    )
  }
})

// jsdom não tem ResizeObserver (o Radix usa nos checkboxes e janelas).
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const messages = await loadMessages('pt')

const order = (over: Partial<OrderDetailDto> = {}): OrderDetailDto => ({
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
      availability: 'HAVE',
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
      availability: 'HAVE',
      retiredQuantity: 0,
      basePrice: null,
      promotion: null,
      nearby: []
    }
  ],
  appliedRules: [],
  ...over
})

const preview = (
  over: Partial<OrderConfirmationPreviewDto> = {}
): OrderConfirmationPreviewDto => ({
  lines: [
    {
      itemId: 'i1',
      name: 'Brinco Lua',
      quantity: 2,
      orderUnitPrice: '30.00',
      currentUnitPrice: '35.00',
      changed: true,
      limitExhausted: false,
      orderDiscount: '0.00',
      discount: '0.00'
    },
    {
      itemId: 'i2',
      name: 'Colar Sol',
      quantity: 1,
      orderUnitPrice: '50.00',
      currentUnitPrice: '50.00',
      changed: false,
      limitExhausted: false,
      orderDiscount: '0.00',
      discount: '0.00'
    }
  ],
  orderTotal: '110.00',
  currentTotal: '120.00',
  changed: true,
  appliedRules: [],
  ruleLost: [],
  ...over
})

const money = (value: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
    .format(value)
    .replace(/\s/g, ' ')
const text = (element: HTMLElement | null) =>
  (element?.textContent ?? '').replace(/\s/g, ' ')

let queryClient: QueryClient
function renderDialog(
  props: Partial<React.ComponentProps<typeof ConfirmOrderDialog>> = {}
) {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  })
  const onClose = vi.fn()
  const view = render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="pt" messages={messages}>
        <ConfirmOrderDialog
          order={order()}
          isAdmin={false}
          open
          onClose={onClose}
          {...props}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
  return { ...view, onClose }
}

const pick = (...labels: string[]) => {
  for (const label of labels) {
    fireEvent.click(screen.getByRole('button', { name: `peça ${label}` }))
  }
}
const submit = () =>
  screen.getByRole('button', { name: 'Confirmar e criar venda' })

/** Escolhe todas as peças do pedido sem retirada: 2 brincos e 1 colar. */
const pickAll = () => pick('B-1', 'B-2', 'C-1')

beforeEach(() => {
  vi.clearAllMocks()
  previewFn.mockResolvedValue({ status: 200, data: preview() })
  confirmFn.mockResolvedValue({ status: 201, data: { saleId: 's1' } })
})

describe('ConfirmOrderDialog', () => {
  it('mostra a diferença de preço linha a linha quando o preço atual mudou e esconde quando não mudou', async () => {
    renderDialog()
    const brinco = await screen.findByTestId('confirm-item-i1')
    await waitFor(() =>
      expect(text(screen.getByTestId('confirm-item-i1'))).toContain(money(35))
    )
    expect(text(brinco)).toContain(money(30))
    expect(brinco.querySelector('[data-testid="price-diff"]')).not.toBeNull()
    const colar = screen.getByTestId('confirm-item-i2')
    expect(colar.querySelector('[data-testid="price-diff"]')).toBeNull()
  })

  it('limite esgotado e promoção aparecem na linha do item', async () => {
    const base = order()
    previewFn.mockResolvedValue({
      status: 200,
      data: preview({
        lines: [
          {
            itemId: 'i1',
            name: 'Brinco Lua',
            quantity: 2,
            orderUnitPrice: '30.00',
            currentUnitPrice: '40.00',
            changed: true,
            limitExhausted: true,
            orderDiscount: '0.00',
            discount: '0.00'
          },
          preview().lines[1]
        ]
      })
    })
    renderDialog({
      order: {
        ...base,
        items: [
          {
            ...base.items[0],
            basePrice: '40.00',
            promotion: { name: 'Natal' }
          },
          base.items[1]
        ]
      }
    })
    const brinco = await screen.findByTestId('confirm-item-i1')
    expect(text(brinco)).toContain('Promoção: Natal')
    expect(brinco.querySelector('[data-testid="item-promo"] s')).not.toBeNull()
    expect(
      await within(brinco).findByTestId('limit-exhausted')
    ).toBeInTheDocument()
    expect(
      screen
        .getByTestId('confirm-item-i2')
        .querySelector('[data-testid="limit-exhausted"]')
    ).toBeNull()
  })

  it('pedido migrado nunca mostra diferença', async () => {
    renderDialog({ order: order({ migrated: true }) })
    await screen.findByTestId('confirm-item-i1')
    await waitFor(() => expect(previewFn).toHaveBeenCalled())
    expect(screen.queryByTestId('price-diff')).toBeNull()
  })

  it('escolher peças exige exatamente quantidade menos retirada por item', async () => {
    renderDialog()
    await waitFor(() => expect(submit()).toBeEnabled())
    pick('B-1', 'C-1') // falta um brinco
    fireEvent.click(submit())
    expect(
      await screen.findByText(/Escolha exatamente 2 peças deste item/)
    ).toBeInTheDocument()
    expect(confirmFn).not.toHaveBeenCalled()
    pick('B-2')
    fireEvent.click(submit())
    await waitFor(() => expect(confirmFn).toHaveBeenCalledTimes(1))
  })

  it('retirar unidades reduz o número de peças exigido e o total', async () => {
    renderDialog()
    await waitFor(() => expect(submit()).toBeEnabled())
    // com os preços atuais: 2 × 35 + 50
    expect(text(screen.getByTestId('confirm-item-i1'))).toContain(
      '0 de 2 peças'
    )
    expect(text(document.body)).toContain(money(120))
    fireEvent.click(
      screen.getByRole('button', { name: 'Retirar mais de Brinco Lua' })
    )
    expect(screen.getByTestId('retired-i1')).toHaveTextContent('1')
    expect(text(screen.getByTestId('confirm-item-i1'))).toContain('0 de 1 peça')
    expect(text(document.body)).toContain(money(85))
    pick('B-1', 'C-1')
    fireEvent.click(submit())
    await waitFor(() => expect(confirmFn).toHaveBeenCalledTimes(1))
    const body = confirmFn.mock.calls[0][0].data
    expect(body.retired).toEqual([{ itemId: 'i1', quantity: 1 }])
    expect(body.pieces).toEqual([
      { itemId: 'i1', productIds: ['p1'] },
      { itemId: 'i2', productIds: ['p4'] }
    ])
  })

  it('retirar tudo desabilita Confirmar e sugere Perdido', async () => {
    renderDialog()
    await waitFor(() => expect(submit()).toBeEnabled())
    fireEvent.click(
      screen.getByRole('button', { name: 'Retirar mais de Brinco Lua' })
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Retirar mais de Brinco Lua' })
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Retirar mais de Colar Sol' })
    )
    expect(submit()).toBeDisabled()
    expect(screen.getByText(/marque o pedido como Perdido/)).toBeInTheDocument()
  })

  it('"Manter o preço do pedido" só aparece para administração e exige motivo', async () => {
    const { unmount } = renderDialog({ isAdmin: false })
    await screen.findByTestId('confirm-item-i1')
    expect(screen.queryByText('Manter o preço do pedido')).toBeNull()
    unmount()

    renderDialog({ isAdmin: true })
    await waitFor(() => expect(submit()).toBeEnabled())
    fireEvent.click(screen.getByText('Manter o preço do pedido'))
    pickAll()
    fireEvent.click(submit())
    expect(
      await screen.findByText('Informe o motivo (mínimo 5 caracteres).')
    ).toBeInTheDocument()
    expect(confirmFn).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Motivo/), {
      target: { value: 'Combinado com a cliente' }
    })
    fireEvent.click(submit())
    await waitFor(() => expect(confirmFn).toHaveBeenCalledTimes(1))
    expect(confirmFn.mock.calls[0][0].data).toMatchObject({
      priceMode: 'KEEP_ORDER',
      keepPriceReason: 'Combinado com a cliente'
    })
  })

  it('enviar chama confirm com priceMode CURRENT por padrão', async () => {
    renderDialog()
    await waitFor(() => expect(submit()).toBeEnabled())
    pickAll()
    fireEvent.click(submit())
    await waitFor(() => expect(confirmFn).toHaveBeenCalledTimes(1))
    expect(confirmFn.mock.calls[0][0]).toMatchObject({
      id: 'o1',
      data: {
        priceMode: 'CURRENT',
        paymentMethod: 'CASH',
        numberInstallments: 1,
        installmentsInterval: 0,
        pieces: [
          { itemId: 'i1', productIds: ['p1', 'p2'] },
          { itemId: 'i2', productIds: ['p4'] }
        ]
      }
    })
    expect(confirmFn.mock.calls[0][0].data.keepPriceReason).toBeUndefined()
  })

  it('sucesso fecha, avisa e atualiza lista e vendas', async () => {
    const { onClose } = renderDialog()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    await waitFor(() => expect(submit()).toBeEnabled())
    pickAll()
    fireEvent.click(submit())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(toastSuccess).toHaveBeenCalledWith(
      'Pedido confirmado e venda criada'
    )
    const keys = invalidate.mock.calls.map((c) => c[0]?.queryKey?.[0])
    expect(keys).toContain('orders')
    expect(keys).toContain('sales')
  })

  it('erro 409 (já confirmado) mostra mensagem e recarrega', async () => {
    confirmFn.mockRejectedValue(
      Object.assign(
        new Error('O pedido está CONFIRMED e não pode ser confirmado'),
        {
          status: 409
        }
      )
    )
    const { onClose } = renderDialog()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    await waitFor(() => expect(submit()).toBeEnabled())
    pickAll()
    fireEvent.click(submit())
    expect(
      await screen.findByText(
        'O pedido está CONFIRMED e não pode ser confirmado'
      )
    ).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(invalidate.mock.calls.map((c) => c[0]?.queryKey?.[0])).toContain(
        'orders'
      )
    )
  })

  it('mostra as regras que se perderam desde o pedido, com o motivo', async () => {
    previewFn.mockResolvedValue({
      status: 200,
      data: preview({
        ruleLost: [
          { code: 'NATAL10', name: 'Natal 10%', kind: 'CONDITION_NOT_MET' },
          { code: null, name: 'Leve 3', kind: 'LIMIT_EXHAUSTED' },
          { code: 'VIP', name: 'Cliente VIP', kind: 'CUSTOMER_LIMIT' },
          { code: 'OLD', name: 'Antiga', kind: 'RULE_UNAVAILABLE' }
        ]
      })
    })
    renderDialog()
    const lost = await screen.findByTestId('rules-lost')
    expect(text(lost)).toContain('Natal 10%')
    expect(text(lost)).toContain('NATAL10')
    expect(text(lost)).toContain('as condições da regra deixaram de valer')
    expect(text(lost)).toContain('o limite de usos da regra esgotou')
    expect(text(lost)).toContain('a cliente já usou a regra o máximo de vezes')
    expect(text(lost)).toContain('a regra não está mais disponível')
  })

  it('mostra as regras com desconto e o desconto da linha quando muda', async () => {
    previewFn.mockResolvedValue({
      status: 200,
      data: preview({
        appliedRules: [
          { code: 'NATAL10', name: 'Natal 10%', discount: '6.00' }
        ],
        lines: [
          {
            ...preview().lines[0],
            changed: false,
            orderDiscount: '8.00',
            discount: '6.00'
          },
          preview().lines[1]
        ]
      })
    })
    renderDialog()
    const rules = await screen.findByTestId('rules-applied')
    expect(text(rules)).toContain('Natal 10%')
    expect(text(rules)).toContain(money(6))
    const brinco = screen.getByTestId('confirm-item-i1')
    const diff = await waitFor(() => {
      const el = brinco.querySelector('[data-testid="discount-diff"]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    expect(text(diff)).toContain(money(8))
    expect(text(diff)).toContain(money(6))
    expect(
      screen
        .getByTestId('confirm-item-i2')
        .querySelector('[data-testid="discount-diff"]')
    ).toBeNull()
  })

  it('o total do rodapé desconta as regras e a parte das unidades retiradas', async () => {
    previewFn.mockResolvedValue({
      status: 200,
      data: preview({
        appliedRules: [
          { code: 'NATAL10', name: 'Natal 10%', discount: '7.00' }
        ],
        lines: [
          {
            ...preview().lines[0],
            orderDiscount: '0.00',
            discount: '7.00'
          },
          preview().lines[1]
        ]
      })
    })
    renderDialog()
    await waitFor(() => expect(submit()).toBeEnabled())
    // 2 × 35 + 50 − 7 de desconto
    expect(text(document.body)).toContain(money(113))
    fireEvent.click(
      screen.getByRole('button', { name: 'Retirar mais de Brinco Lua' })
    )
    // sai 1 brinco: 35 + 50 − metade do desconto da linha (3,50)
    expect(text(document.body)).toContain(money(81.5))
  })

  it('manter o preço (admin): o bloco mostra os descontos GRAVADOS do pedido, escalados pelas retiradas, e esconde as regras perdidas', async () => {
    previewFn.mockResolvedValue({
      status: 200,
      data: preview({
        // o recálculo da prévia seria outro (e perderia uma regra)
        appliedRules: [
          { code: 'NATAL10', name: 'Natal 10%', discount: '1.00' }
        ],
        ruleLost: [
          { code: 'VIP', name: 'Cliente VIP', kind: 'CONDITION_NOT_MET' }
        ],
        lines: [
          {
            ...preview().lines[0],
            orderDiscount: '8.00',
            discount: '1.00'
          },
          preview().lines[1]
        ]
      })
    })
    renderDialog({
      isAdmin: true,
      order: order({
        appliedRules: [
          { code: 'NATAL10', name: 'Natal 10%', discount: '5.00' },
          { code: null, name: 'Leve 3', discount: '3.00' }
        ]
      })
    })
    await waitFor(() => expect(submit()).toBeEnabled())
    fireEvent.click(screen.getByText('Manter o preço do pedido'))
    const rules = await screen.findByTestId('rules-applied')
    expect(text(rules)).toContain(money(5))
    expect(text(rules)).toContain(money(3))
    expect(text(rules)).not.toContain(money(1))
    expect(screen.queryByTestId('rules-lost')).toBeNull()
    // retira 1 dos 2 brincos: ficam metade dos descontos (4,00 de 8,00)
    fireEvent.click(
      screen.getByRole('button', { name: 'Retirar mais de Brinco Lua' })
    )
    await waitFor(() => {
      const shown = text(screen.getByTestId('rules-applied'))
      expect(shown).toContain(money(2.5))
      expect(shown).toContain(money(1.5))
    })
  })

  it('sem regras perdidas nem aplicadas, nenhum bloco de regras', async () => {
    renderDialog()
    await screen.findByTestId('confirm-item-i1')
    expect(screen.queryByTestId('rules-lost')).toBeNull()
    expect(screen.queryByTestId('rules-applied')).toBeNull()
  })
})
