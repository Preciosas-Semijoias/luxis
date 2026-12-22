import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMessages } from '@/lib/i18n/load-messages'
import { BatchCreateForm } from './batch-create-form'

const h = vi.hoisted(() => ({
  createBatch: vi.fn(),
  createSupplier: vi.fn(),
  push: vi.fn()
}))
vi.mock('@/hooks/use-code-suggestion', () => ({
  useCategoryCodeSuggestion: () => undefined,
  useModelCodeSuggestion: () => undefined
}))
vi.mock('@/lib/i18n/navigation', () => ({
  useRouter: () => ({ push: h.push })
}))
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }))
vi.mock('@/hooks/use-suppliers', () => ({
  useGetSuppliers: () => ({
    data: [{ id: 's1', name: { value: 'Ouro Sul' } }],
    isLoading: false
  }),
  useCreateSupplier: () => ({ mutateAsync: h.createSupplier })
}))
vi.mock('@/hooks/use-product-models', () => ({
  useGetModels: () => ({
    data: [
      {
        id: 'm1',
        name: { value: 'Lua' },
        categoryId: 'c1',
        suggestedPrice: { value: '99.90' }
      }
    ],
    isLoading: false
  })
}))
vi.mock('@/hooks/use-categories', () => ({
  useGetCategories: () => ({
    data: [{ id: 'c1', name: { value: 'Brincos' }, status: 'ACTIVE' }]
  }),
  useCreateCategory: () => ({ mutateAsync: vi.fn() })
}))
vi.mock('@/hooks/use-media-upload', () => ({
  useMediaUpload: () => ({ upload: vi.fn(), uploading: false })
}))
vi.mock('@/hooks/use-batches', () => ({
  useCreateBatch: () => ({ mutateAsync: h.createBatch })
}))
// O calendário não importa aqui: um campo de texto com a data em ISO.
vi.mock('@/components/form/form-date-picker', () => ({
  FormDatePicker: ({
    value,
    onChange,
    id
  }: {
    value: string
    onChange: (v: string) => void
    id?: string
  }) => (
    <input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
  )
}))

const messages = await loadMessages('pt')

function setup() {
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <BatchCreateForm />
    </NextIntlClientProvider>
  )
}
const type = (name: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } })
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))
const openCombobox = (name: RegExp) =>
  fireEvent.click(screen.getByRole('combobox', { name }))

async function addLua() {
  openCombobox(/Adicionar modelo/)
  fireEvent.click(screen.getByRole('option', { name: /Lua/ }))
  type(/Quantidade/, '10')
  type(/Custo unitário/, '40')
  click('Adicionar')
  await screen.findByText(/10 un/)
}

describe('BatchCreateForm', () => {
  beforeEach(() => {
    h.createBatch.mockReset().mockResolvedValue({})
    h.createSupplier.mockReset()
    h.push.mockReset()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('criar novo modelo abre o painel com o texto buscado', () => {
    setup()
    openCombobox(/Adicionar modelo/)
    fireEvent.change(screen.getByPlaceholderText('Buscar modelo...'), {
      target: { value: 'Gota' }
    })
    fireEvent.click(screen.getByText('Criar novo modelo'))
    expect(screen.getByLabelText(/Nome do modelo/)).toHaveValue('Gota')
  })

  it('modelo adicionado aparece na lista com quantidade, custo e venda', async () => {
    setup()
    await addLua()
    expect(screen.getByText(/10 un/).textContent).toMatch(
      /Brincos · 10 un · custo R\$\s40,00 · venda R\$\s99,90/
    )
  })

  it('escolher um modelo que já está no lote abre a edição dele', async () => {
    setup()
    await addLua()
    openCombobox(/Adicionar modelo/)
    fireEvent.click(screen.getByRole('option', { name: /Lua/ }))
    expect(await screen.findByText('Editar modelo do lote')).toBeInTheDocument()
    expect(screen.getByLabelText(/Quantidade/)).toHaveValue(10)
    type(/Quantidade/, '12')
    click('Salvar')
    expect(await screen.findByText(/12 un/)).toBeInTheDocument()
    expect(screen.queryByText(/10 un/)).toBeNull()
  })

  it('o lote envia as entradas no formato da API', async () => {
    setup()
    openCombobox(/Fornecedor/)
    fireEvent.click(screen.getByRole('option', { name: 'Ouro Sul' }))
    type(/Data de chegada/, '2026-12-20')
    await addLua()
    click('Registrar lote')
    await waitFor(() => expect(h.createBatch).toHaveBeenCalledTimes(1))
    expect(h.createBatch).toHaveBeenCalledWith({
      supplierId: 's1',
      arrivalDate: '2026-12-20T00:00:00.000Z',
      entries: [
        {
          modelId: 'm1',
          modelName: 'Lua',
          categoryId: 'c1',
          quantity: 10,
          unitCost: '40.00',
          salePrice: '99.90',
          photoUrl: ''
        }
      ]
    })
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/home/batches'))
  })

  it('fornecedor criado volta selecionado', async () => {
    h.createSupplier.mockResolvedValue({
      data: { id: 's2', name: { value: 'Prata Norte' } }
    })
    setup()
    openCombobox(/Fornecedor/)
    fireEvent.change(screen.getByPlaceholderText('Buscar fornecedor...'), {
      target: { value: 'Prata Norte' }
    })
    fireEvent.click(screen.getByText('Criar novo fornecedor'))
    expect(await screen.findByLabelText(/^Nome/)).toHaveValue('Prata Norte')
    type(/Telefone/, '11987654321')
    click('Criar fornecedor')
    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: /Fornecedor/ })
      ).toHaveTextContent('Prata Norte')
    )
    expect(h.createSupplier).toHaveBeenCalledTimes(1)
  })
})
