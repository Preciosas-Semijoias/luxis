import type { UseFormReturn } from 'react-hook-form'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SaleCreateForm } from '@/components/sales/sale-create-form'
import { SaleDialog } from '@/components/sales/sale-dialog'
import type { ReactNode } from 'react'

const {
  pushMock,
  backMock,
  createSaleMock,
  availableProductsMock,
  customersMock,
  searchParamsState,
  authStoreState
} = vi.hoisted(() => ({
  searchParamsState: { value: '' },
  pushMock: vi.fn(),
  backMock: vi.fn(),
  createSaleMock: vi.fn(),
  availableProductsMock: {
    data: [
      {
        categoryId: 'cat-1',
        categoryName: 'Categoria A',
        models: [
          {
            modelId: 'model-1',
            modelName: 'Modelo X',
            products: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                serialNumber: 'SER-001',
                salePrice: '100.00'
              },
              {
                id: '22222222-2222-4222-8222-222222222222',
                serialNumber: 'SER-002',
                salePrice: '150.00'
              }
            ]
          }
        ]
      }
    ]
  },
  customersMock: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      name: { value: 'Cliente Teste' }
    }
  ],
  authStoreState: {
    user: {
      role: 'ADMIN' as const
    }
  }
}))

const createCustomerMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/i18n/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    back: backMock
  })
}))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(searchParamsState.value)
}))

vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: () => authStoreState
}))

vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations:
    (namespace?: string) => (key: string, values?: Record<string, unknown>) => {
      if (
        namespace === 'SaleCreateForm' &&
        key === 'selectedCount' &&
        values?.count
      ) {
        return `Selecionados: ${values.count}`
      }
      if (
        namespace === 'SaleEditDialog' &&
        key === 'selectedProducts' &&
        values?.count
      ) {
        return `Produtos selecionados: ${values.count}`
      }
      if (namespace === 'SaleEditDialog' && key === 'groupCount') {
        return `${values?.modelName} (${values?.count})`
      }
      if (namespace === 'SaleCreateForm' && key === 'groupCount') {
        return `${values?.modelName} (${values?.count})`
      }
      return key
    }
}))

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-query')>(
    '@tanstack/react-query'
  )
  return {
    ...actual,
    useQueryClient: () => ({})
  }
})

vi.mock('@/hooks/use-sales', () => ({
  useGetAvailableProductsToSell: () => ({
    data: availableProductsMock
  }),
  useCreateSale: () => ({
    mutate: createSaleMock,
    isPending: false
  })
}))

vi.mock('@/hooks/use-customers', () => ({
  useCustomersPage: () => ({
    data: { items: customersMock, total: customersMock.length },
    isLoading: false
  }),
  useGetCustomer: (id?: string) => ({
    data: customersMock.find((c) => c.id === id)
  }),
  useCreateCustomer: () => ({
    mutateAsync: createCustomerMock
  })
}))

// Painel do cliente: mostra os valores e envia o formulário recebido.
vi.mock('@/components/sales/add-customer-dialog', () => ({
  AddCustomerDialog: ({
    showNewCustomerDialog,
    newCustomerForm,
    onCreate
  }: {
    showNewCustomerDialog: boolean
    newCustomerForm: UseFormReturn<{ name: string; phone: string }>
    onCreate: (values: { name: string; phone: string }) => unknown
  }) =>
    showNewCustomerDialog ? (
      <form
        data-testid="novo-cliente"
        onSubmit={newCustomerForm.handleSubmit(onCreate)}
      >
        <input aria-label="nome-novo" {...newCustomerForm.register('name')} />
        <input aria-label="fone-novo" {...newCustomerForm.register('phone')} />
      </form>
    ) : null
}))

vi.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  PopoverTrigger: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  PopoverContent: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  )
}))

vi.mock('@/components/ui/calendar', () => ({
  Calendar: ({ onSelect }: { onSelect?: (date: Date) => void }) => (
    <button
      type="button"
      onClick={() => onSelect?.(new Date('2026-03-24T00:00:00.000Z'))}
    >
      Selecionar data de teste
    </button>
  )
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogContent: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  DialogDescription: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  DialogFooter: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  DialogHeader: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  DialogTitle: ({ children }: { children: ReactNode }) => <div>{children}</div>
}))

function renderWithQueryClient(ui: React.ReactNode) {
  const queryClient = new QueryClient()
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
  )
}

describe('sales forms', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  beforeEach(() => {
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    vi.stubGlobal('ResizeObserver', ResizeObserverMock)
    Element.prototype.scrollIntoView = vi.fn()
    pushMock.mockReset()
    backMock.mockReset()
    createSaleMock.mockReset()
    searchParamsState.value = ''
  })

  const customerTrigger = () =>
    document.querySelector('[data-slot=form-combobox]') as HTMLElement

  it('pré-seleciona o cliente vindo de ?customerId', async () => {
    searchParamsState.value = 'customerId=33333333-3333-4333-8333-333333333333'
    renderWithQueryClient(<SaleCreateForm />)
    await waitFor(() =>
      expect(customerTrigger().textContent).toContain('Cliente Teste')
    )
  })

  it('ignora ?customerId desconhecido e abre o formulário vazio', () => {
    searchParamsState.value = 'customerId=99999999-9999-4999-8999-999999999999'
    renderWithQueryClient(<SaleCreateForm />)
    expect(customerTrigger().textContent).toContain('selectCustomer')
  })

  const createFromSearch = (search: string) => {
    renderWithQueryClient(<SaleCreateForm />)
    fireEvent.change(screen.getByPlaceholderText('searchCustomer'), {
      target: { value: search }
    })
    fireEvent.click(screen.getByText('createNewCustomer'))
  }

  it('cliente nova a partir do telefone buscado preenche o telefone', () => {
    createFromSearch('11987654321')
    expect(screen.getByLabelText('nome-novo')).toHaveValue('')
    expect(screen.getByLabelText('fone-novo')).toHaveValue('11987654321')
  })

  it('nome em minúsculas é enviado como o servidor aceita', async () => {
    createCustomerMock.mockResolvedValue({
      data: { id: '33333333-3333-4333-8333-333333333333' }
    })
    createFromSearch('maria silva')
    expect(screen.getByLabelText('nome-novo')).toHaveValue('Maria Silva')
    fireEvent.change(screen.getByLabelText('nome-novo'), {
      target: { value: 'ana de souza' }
    })
    fireEvent.change(screen.getByLabelText('fone-novo'), {
      target: { value: '11987654321' }
    })
    fireEvent.submit(screen.getByTestId('novo-cliente'))
    await waitFor(() =>
      expect(createCustomerMock).toHaveBeenCalledWith({
        name: 'Ana de Souza',
        phone: '11987654321'
      })
    )
    await waitFor(() =>
      expect(customerTrigger().textContent).toContain('Cliente Teste')
    )
  })

  it('mostra as três seções no desktop', () => {
    renderWithQueryClient(<SaleCreateForm />)
    expect(screen.getByText('sections.customer')).toBeInTheDocument()
    expect(screen.getByText('sections.products')).toBeInTheDocument()
    expect(screen.getByText('sections.payment')).toBeInTheDocument()
  })

  it('não envia sem cliente e sem peças, e mostra os erros', async () => {
    renderWithQueryClient(<SaleCreateForm />)
    fireEvent.click(screen.getByRole('button', { name: 'submit' }))
    expect(
      await screen.findByText('validation.selectCustomer')
    ).toBeInTheDocument()
    expect(
      screen.getByText('validation.selectAtLeastOneProduct')
    ).toBeInTheDocument()
    expect(createSaleMock).not.toHaveBeenCalled()
  })

  it('submete criacao de venda e redireciona para a confirmacao', async () => {
    createSaleMock.mockImplementation((_payload, options) => {
      options?.onSuccess?.({ id: 'sale-123' })
    })

    renderWithQueryClient(<SaleCreateForm />)

    fireEvent.click(screen.getByText('Cliente Teste'))
    // Seletor de peças: o cartão do modelo adiciona a próxima peça (SER-001,
    // R$ 100,00) e mostra o total
    fireEvent.click(screen.getAllByRole('button', { name: 'addOne' })[0])
    await waitFor(() =>
      expect(screen.getAllByText(/100,00/).length).toBeGreaterThan(0)
    )
    fireEvent.click(screen.getByRole('button', { name: 'submit' }))

    await waitFor(() => {
      expect(createSaleMock).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: '33333333-3333-4333-8333-333333333333',
          productIds: ['11111111-1111-4111-8111-111111111111'],
          paymentMethod: 'CASH',
          numberInstallments: 1,
          installmentsInterval: 0
        }),
        expect.any(Object)
      )
    })

    expect(pushMock).toHaveBeenCalledWith(
      '/home/sales/new/confirmation?saleId=sale-123'
    )
  })

  it('no mobile vira passo a passo e não avança sem cliente', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }))
    )
    renderWithQueryClient(<SaleCreateForm />)
    expect(screen.getByRole('navigation')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /continue/ }))
    expect(
      await screen.findByText('validation.selectCustomer')
    ).toBeInTheDocument()
    // Continua no primeiro passo: a seção de pagamento está escondida
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(createSaleMock).not.toHaveBeenCalled()
  })

  it('salva edicao da venda com os produtos selecionados', async () => {
    const onSave = vi.fn()

    renderWithQueryClient(
      <SaleDialog
        isOpen
        onClose={vi.fn()}
        onSave={onSave}
        sale={
          {
            id: 'sale-1',
            products: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                serialNumber: 'SER-001',
                salePrice: '100.00'
              }
            ]
          } as any
        }
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'saveChanges' }))

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith('sale-1', {
        productIds: ['11111111-1111-4111-8111-111111111111']
      })
    })
  })
})
