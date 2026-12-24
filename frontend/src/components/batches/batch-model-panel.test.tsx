import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category, ProductModel } from '@/lib/api-types'
import { loadMessages } from '@/lib/i18n/load-messages'
import { queryKeys } from '@/lib/query-keys'
import type { BatchEntry, BatchModelTarget } from './batch-entry'
import { BatchModelPanel } from './batch-model-panel'

const createCategory = vi.hoisted(() => vi.fn())
const invalidateQueries = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/use-categories', () => ({
  useCreateCategory: () => ({ mutateAsync: createCategory })
}))
vi.mock('@/hooks/use-code-suggestion', () => ({
  useCategoryCodeSuggestion: () => undefined,
  useModelCodeSuggestion: () => suggestion.model
}))
const upload = vi.hoisted(() => vi.fn())
vi.mock('@/hooks/use-media-upload', () => ({
  useMediaUpload: () => ({ upload, uploading: false })
}))
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries })
}))

const suggestion: { model?: string } = {}

const messages = await loadMessages('pt')

const categories = [
  { id: 'c1', name: { value: 'Brincos' }, status: 'ACTIVE' }
] as unknown as Category[]
const lua = {
  id: 'm1',
  name: { value: 'Lua' },
  categoryId: 'c1',
  suggestedPrice: { value: '99.90' },
  status: 'ACTIVE'
} as unknown as ProductModel
const gota: BatchEntry = {
  modelId: 'novo-1',
  modelName: 'Gota',
  categoryId: 'c1',
  quantity: 3,
  unitCost: '40.00',
  salePrice: '149.90'
}

function setup({
  target = { mode: 'new' },
  entries = [],
  onSave = vi.fn()
}: {
  target?: BatchModelTarget
  entries?: BatchEntry[]
  onSave?: ReturnType<typeof vi.fn>
} = {}) {
  const onClose = vi.fn()
  render(
    <NextIntlClientProvider locale="pt" messages={messages as never}>
      <BatchModelPanel
        target={target}
        onClose={onClose}
        categories={categories}
        models={[lua]}
        entries={entries}
        onSave={onSave as never}
      />
    </NextIntlClientProvider>
  )
  return { onSave, onClose }
}

const field = (name: RegExp) => screen.getByLabelText(name)
const type = (name: RegExp, value: string) =>
  fireEvent.change(field(name), { target: { value } })
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))

function chooseCategory(label: string) {
  fireEvent.click(screen.getByRole('combobox', { name: /Categoria/ }))
  fireEvent.click(screen.getByRole('option', { name: label }))
}
function openNewCategory(search: string) {
  fireEvent.click(screen.getByRole('combobox', { name: /Categoria/ }))
  fireEvent.change(screen.getByPlaceholderText('Buscar categoria...'), {
    target: { value: search }
  })
  fireEvent.click(screen.getByText('Criar nova categoria'))
}
function fillBatchFields() {
  type(/Quantidade/, '10')
  type(/Custo unitário/, '40')
  type(/Preço de venda/, '149,9')
}

describe('BatchModelPanel', () => {
  beforeEach(() => {
    createCategory.mockReset()
    invalidateQueries.mockReset().mockResolvedValue(undefined)
    createCategory.mockImplementation(async ({ name }: { name: string }) => ({
      data: { id: 'c-nova', name: { value: name }, status: 'ACTIVE' }
    }))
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

  it.each([
    [new Error('A imagem passa de 50 MB'), 'A imagem passa de 50 MB'],
    [new Error(''), 'Não foi possível enviar a foto.']
  ])('mostra o motivo da falha da foto (%s)', async (cause, shown) => {
    upload.mockRejectedValueOnce(cause)
    setup()
    fireEvent.change(document.querySelector('input[type="file"]') as Element, {
      target: { files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })] }
    })
    expect(await screen.findByText(shown)).toBeInTheDocument()
  })

  it('adiciona modelo novo com quantidade, custo e venda', async () => {
    const { onSave, onClose } = setup()
    type(/Nome do modelo/, 'Gota')
    chooseCategory('Brincos')
    fillBatchFields()
    click('Adicionar')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        modelId: expect.any(String),
        modelName: 'Gota',
        categoryId: 'c1',
        quantity: 10,
        unitCost: '40.00',
        salePrice: '149.90'
      })
    )
  })

  it('cria a categoria só ao adicionar, no mesmo painel', async () => {
    const { onSave } = setup()
    type(/Nome do modelo/, 'Gota')
    openNewCategory('Colares')
    expect(field(/Nome da nova categoria/)).toHaveValue('Colares')
    expect(document.querySelectorAll('[data-slot=sheet-content]')).toHaveLength(
      1
    )
    expect(document.querySelector('[data-slot=dialog-content]')).toBeNull()
    fillBatchFields()
    expect(createCategory).not.toHaveBeenCalled()
    click('Adicionar')
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(createCategory).toHaveBeenCalledTimes(1)
    expect(createCategory).toHaveBeenCalledWith({ name: 'Colares' })
    expect(onSave.mock.calls[0][0].categoryId).toBe('c-nova')
  })

  it('escolher uma existente volta para a lista de categorias', () => {
    setup()
    openNewCategory('Colares')
    click('Escolher uma existente')
    expect(screen.getByRole('combobox', { name: /Categoria/ })).toBeVisible()
  })

  it('categoria existente com outra grafia é reaproveitada', async () => {
    const { onSave } = setup()
    type(/Nome do modelo/, 'Gota')
    openNewCategory('x')
    type(/Nome da nova categoria/, 'brincos ')
    fillBatchFields()
    click('Adicionar')
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(createCategory).not.toHaveBeenCalled()
    expect(onSave.mock.calls[0][0].categoryId).toBe('c1')
  })

  it('falha ao gravar a categoria mantém o painel preenchido', async () => {
    createCategory.mockRejectedValue(new Error('sem rede'))
    const { onSave, onClose } = setup()
    type(/Nome do modelo/, 'Gota')
    openNewCategory('Colares')
    fillBatchFields()
    click('Adicionar')
    expect(await screen.findByText(/sem rede/)).toHaveAttribute('role', 'alert')
    expect(field(/Nome do modelo/)).toHaveValue('Gota')
    expect(field(/Quantidade/)).toHaveValue(10)
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('não grava a categoria duas vezes', async () => {
    const onSave = vi.fn().mockImplementationOnce(() => {
      throw new Error('falhou')
    })
    const { onClose } = setup({ onSave })
    type(/Nome do modelo/, 'Gota')
    openNewCategory('Colares')
    fillBatchFields()
    click('Adicionar')
    await screen.findByText(/falhou/)
    click('Adicionar')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(createCategory).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[1][0].categoryId).toBe('c-nova')
  })

  it('descartar não grava categoria', async () => {
    const { onClose } = setup()
    type(/Nome do modelo/, 'Gota')
    openNewCategory('Colares')
    click('Cancelar')
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(createCategory).not.toHaveBeenCalled()
  })

  it('recusa modelo que já está no lote', async () => {
    const { onSave } = setup({ entries: [gota] })
    type(/Nome do modelo/, 'gôta')
    chooseCategory('Brincos')
    fillBatchFields()
    click('Adicionar')
    expect(await screen.findByText(/já está no lote/)).toHaveAttribute(
      'role',
      'alert'
    )
    expect(onSave).not.toHaveBeenCalled()
  })

  it('usar o existente mantém os valores digitados', async () => {
    const { onSave } = setup()
    type(/Nome do modelo/, 'lua')
    chooseCategory('Brincos')
    fillBatchFields()
    click('Usar o existente')
    expect(screen.queryByLabelText(/Nome do modelo/)).toBeNull()
    click('Adicionar')
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        modelId: 'm1',
        quantity: 10,
        unitCost: '40.00',
        salePrice: '149.90'
      })
    )
  })

  it('modelo existente já traz o preço de tabela', () => {
    setup({ target: { mode: 'existing', model: lua } })
    expect(field(/Preço de venda/)).toHaveValue('99.90')
    expect(field(/Custo unitário/)).toHaveValue('')
    expect(
      screen.queryByRole('button', { name: 'Adicionar e criar outro' })
    ).toBeNull()
  })

  it('adicionar e criar outro limpa e mantém aberto', async () => {
    const { onSave, onClose } = setup()
    type(/Nome do modelo/, 'Gota')
    chooseCategory('Brincos')
    fillBatchFields()
    click('Adicionar e criar outro')
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(field(/Nome do modelo/)).toHaveFocus())
    expect(field(/Nome do modelo/)).toHaveValue('')
    expect(field(/Custo unitário/)).toHaveValue('')
    expect(onClose).not.toHaveBeenCalled()
  })

  it.each(['0', '1001'])('quantidade %s é recusada', async (quantity) => {
    const { onSave } = setup({ target: { mode: 'existing', model: lua } })
    type(/Custo unitário/, '40')
    type(/Quantidade/, quantity)
    click('Adicionar')
    expect(await screen.findByText(/de 1 a 1000/)).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('edição de modelo ainda não gravado permite mudar o nome', async () => {
    const { onSave } = setup({
      target: { mode: 'edit', index: 2, entry: gota },
      entries: [
        { ...gota, modelId: 'a', modelName: 'A' },
        { ...gota, modelId: 'b', modelName: 'B' },
        gota
      ]
    })
    type(/Nome do modelo/, 'Gota dupla')
    click('Salvar')
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: 'novo-1', modelName: 'Gota dupla' }),
      2
    )
  })

  it('edição de modelo cadastrado só mostra os dados do lote', () => {
    setup({
      target: {
        mode: 'edit',
        index: 0,
        entry: { ...gota, modelId: 'm1', modelName: 'Lua' },
        model: lua
      }
    })
    expect(screen.queryByLabelText(/Nome do modelo/)).toBeNull()
    expect(field(/Quantidade/)).toHaveValue(3)
    expect(field(/Preço de venda/)).toHaveValue('149.90')
  })

  it('imagem provisória não aparece como foto na edição, mas é mantida', async () => {
    const first = setup()
    type(/Nome do modelo/, 'Gota')
    chooseCategory('Brincos')
    fillBatchFields()
    click('Adicionar')
    await waitFor(() => expect(first.onSave).toHaveBeenCalledTimes(1))
    const entry = first.onSave.mock.calls[0][0] as BatchEntry
    expect(entry.photoUrl).toMatch(/^https:/)
    cleanup()

    const { onSave } = setup({ target: { mode: 'edit', index: 0, entry } })
    expect(screen.queryByAltText('Prévia da foto')).toBeNull()
    click('Salvar')
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0].photoUrl).toBe(entry.photoUrl)
  })

  it('busca em minúsculas vira um nome de categoria aceito pelo servidor', async () => {
    setup()
    type(/Nome do modelo/, 'Gota')
    openNewCategory('colares')
    expect(field(/Nome da nova categoria/)).toHaveValue('Colares')
    type(/Nome da nova categoria/, 'colares longos')
    fillBatchFields()
    click('Adicionar')
    await waitFor(() =>
      expect(createCategory).toHaveBeenCalledWith({ name: 'Colares Longos' })
    )
  })

  it('nome de categoria que o servidor recusa é explicado no campo', async () => {
    const { onSave } = setup()
    type(/Nome do modelo/, 'Gota')
    openNewCategory('Brincos 2')
    fillBatchFields()
    click('Adicionar')
    expect(await screen.findByText(/Use só letras/)).toBeInTheDocument()
    expect(createCategory).not.toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('erro ao gravar a categoria recarrega a lista, para não duplicar', async () => {
    createCategory.mockRejectedValue(new Error('sem resposta'))
    setup()
    type(/Nome do modelo/, 'Gota')
    openNewCategory('Colares')
    fillBatchFields()
    click('Adicionar')
    await screen.findByText(/sem resposta/)
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: queryKeys.categories.all()
    })
  })

  it('modelo novo leva a sigla escolhida; repetida no lote é barrada', async () => {
    suggestion.model = 'GOTB'
    const { onSave } = setup({
      entries: [{ ...gota, categoryId: 'c1', modelCode: 'GOTA' }]
    })
    type(/Nome do modelo/, 'Gotas')
    chooseCategory('Brincos')
    fillBatchFields()
    expect(field(/Sigla do modelo/)).toHaveValue('GOTB')
    type(/Sigla do modelo/, 'gota')
    click('Adicionar')
    expect(await screen.findByText(/GOTA já é de/)).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
    type(/Sigla do modelo/, 'epr')
    click('Adicionar')
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0].modelCode).toBe('EPR')
    suggestion.model = undefined
  })
})
