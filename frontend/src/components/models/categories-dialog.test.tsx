import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import pt from '@/messages/pt.json'
import { ApiError } from '@/lib/api-client'
import { CategoriesDialog } from './categories-dialog'

const h = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  toastError: vi.fn(),
  suggestion: { value: undefined as string | undefined }
}))
vi.mock('@/hooks/use-categories', () => ({
  useCreateCategory: () => ({ mutateAsync: h.create, isPending: false })
}))
vi.mock('@/api/categories/categories', () => ({
  useUpdateCategory: () => ({ mutateAsync: h.update, isPending: false })
}))
vi.mock('@/hooks/use-code-suggestion', () => ({
  useCategoryCodeSuggestion: () => h.suggestion.value
}))
vi.mock('sonner', () => ({
  toast: { error: h.toastError, success: vi.fn() }
}))

const setup = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="pt" messages={pt as never}>
        <CategoriesDialog
          isOpen
          onClose={vi.fn()}
          categories={[
            {
              id: 'c1',
              name: { value: 'Colares' },
              status: 'ACTIVE',
              code: 'COLA'
            } as never
          ]}
          models={[]}
          canCreate
          canUpdate
        />
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
const create = (name: string) => {
  fireEvent.change(screen.getByLabelText('Nome da nova categoria'), {
    target: { value: name }
  })
  fireEvent.click(screen.getByRole('button', { name: 'Criar' }))
}

describe('CategoriesDialog', () => {
  beforeEach(() => {
    h.create.mockReset().mockResolvedValue({})
    h.update.mockReset().mockResolvedValue({})
    h.toastError.mockReset()
    h.suggestion.value = undefined
  })

  it('ajusta as maiúsculas sozinha ao criar', async () => {
    setup()
    create('pulseiras  LONGAS')
    await waitFor(() =>
      expect(h.create).toHaveBeenCalledWith({ name: 'Pulseiras Longas' })
    )
  })

  it('explica a regra antes e no erro, sem chamar o servidor', () => {
    setup()
    expect(screen.getByText(pt.CategoriesDialog.nameHint)).toBeInTheDocument()
    create('Anéis 18k')
    expect(screen.getByRole('alert')).toHaveTextContent(
      pt.CategoriesDialog.nameInvalid
    )
    expect(h.create).not.toHaveBeenCalled()
  })

  it('renomear segue a mesma regra', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Renomear' }))
    fireEvent.change(screen.getByDisplayValue('Colares'), {
      target: { value: 'colares finos' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(h.update).toHaveBeenCalledWith({
        id: 'c1',
        data: { name: 'Colares Finos' }
      })
    )
  })

  it('erro do servidor diz o motivo', async () => {
    h.create.mockRejectedValue(new ApiError('Motivo do servidor.', 409))
    setup()
    create('Tiaras')
    await waitFor(() =>
      expect(h.toastError).toHaveBeenCalledWith(
        pt.CategoriesDialog.createError,
        { description: 'Motivo do servidor.' }
      )
    )
  })

  it('cria com a sigla escolhida e recusa a que já tem dona', async () => {
    h.suggestion.value = 'COLB'
    setup()
    fireEvent.change(screen.getByLabelText('Nome da nova categoria'), {
      target: { value: 'Colas' }
    })
    const code = screen.getByLabelText('Sigla')
    expect(code).toHaveValue('COLB')
    fireEvent.change(code, { target: { value: 'cola' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar' }))
    expect(screen.getByText(/COLA já é de "Colares"/)).toBeInTheDocument()
    expect(h.create).not.toHaveBeenCalled()
    fireEvent.change(code, { target: { value: 'kola' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar' }))
    await waitFor(() =>
      expect(h.create).toHaveBeenCalledWith({ name: 'Colas', code: 'KOLA' })
    )
  })

  it('troca só a sigla de uma categoria existente', async () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Renomear' }))
    expect(screen.getByText(/próximos lotes/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Sigla'), {
      target: { value: 'CLR' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(h.update).toHaveBeenCalledWith({
        id: 'c1',
        data: { name: 'Colares', code: 'CLR' }
      })
    )
  })
})
