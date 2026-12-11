import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import pt from '@/messages/pt.json'

const { role, hooks } = vi.hoisted(() => ({
  role: { value: 'ADMIN' as string },
  hooks: {
    useModelSupplierSpecs: vi.fn(),
    useUpsertModelSupplierSpec: vi.fn(),
    useDeleteModelSupplierSpec: vi.fn(),
    useGetSuppliers: vi.fn()
  }
}))
vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: (selector?: (state: unknown) => unknown) => {
    const state = { user: { role: role.value } }
    return selector ? selector(state) : state
  }
}))
vi.mock('@/hooks/use-specs', () => hooks)
vi.mock('@/hooks/use-suppliers', () => ({
  useGetSuppliers: hooks.useGetSuppliers
}))
vi.mock('@/components/ui/select', async () =>
  (await import('@/test/native-select')).nativeSelectModule()
)

import { ModelSupplierSpecs } from '@/components/specs/model-supplier-specs'

const specA = {
  id: 'sp1',
  modelId: 'm1',
  supplierId: 's1',
  supplierName: 'Fornecedor A',
  agreedWeightG: 2.5,
  agreedPlatingMilesimos: 3,
  agreedBaseMetal: 'BRASS',
  weightTolerancePct: 5
}
const mutation = () => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false
})

function setup(
  data: unknown[] | undefined,
  extra: Record<string, unknown> = {}
) {
  hooks.useModelSupplierSpecs.mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    ...extra
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="pt" messages={pt}>
        <ModelSupplierSpecs modelId="m1" modelName="Anel Solitário" />
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
}

describe('ModelSupplierSpecs', () => {
  let upsert: ReturnType<typeof mutation>
  let remove: ReturnType<typeof mutation>
  beforeEach(() => {
    role.value = 'ADMIN'
    for (const hook of Object.values(hooks)) hook.mockReset()
    upsert = mutation()
    remove = mutation()
    hooks.useUpsertModelSupplierSpec.mockReturnValue(upsert)
    hooks.useDeleteModelSupplierSpec.mockReturnValue(remove)
    hooks.useGetSuppliers.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [
        { id: 's1', name: { value: 'Fornecedor A' } },
        { id: 's2', name: { value: 'Fornecedor B' } }
      ]
    })
  })

  it('lista o combinado de cada fornecedor', () => {
    setup([specA])
    const row = screen.getByText('Fornecedor A').closest('li') as HTMLElement
    expect(row.textContent).toContain('2,5 g')
    expect(row.textContent).toContain('Latão')
    expect(row.textContent).toContain('5%')
  })

  it('sem combinado mostra o estado vazio', () => {
    setup([])
    expect(
      screen.getByText('Nenhum combinado cadastrado para este modelo.')
    ).toBeTruthy()
  })

  it('adicionar: escolhe o fornecedor e grava o combinado', async () => {
    setup([specA])
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar combinado' }))
    const options = within(screen.getByLabelText('Fornecedor')).getAllByRole(
      'option'
    )
    // Fornecedor que já tem combinado não se repete na lista.
    expect(options.map((o) => o.textContent)).toEqual(['', 'Fornecedor B'])
    fireEvent.change(screen.getByLabelText('Fornecedor'), {
      target: { value: 's2' }
    })
    fireEvent.change(screen.getByLabelText('Peso combinado (g)'), {
      target: { value: '250,5' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar combinado' }))
    await waitFor(() =>
      expect(upsert.mutateAsync).toHaveBeenCalledWith({
        modelId: 'm1',
        supplierId: 's2',
        data: {
          agreedWeightG: 250.5,
          agreedPlatingMilesimos: null,
          agreedBaseMetal: null
        }
      })
    )
  })

  it('editar mantém o fornecedor e valida os limites', async () => {
    setup([specA])
    fireEvent.click(
      screen.getByRole('button', { name: 'Editar combinado de Fornecedor A' })
    )
    fireEvent.change(screen.getByLabelText('Peso combinado (g)'), {
      target: { value: '2,3456' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar combinado' }))
    expect(upsert.mutateAsync).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(
      /no máximo 3 casas decimais/
    )
    fireEvent.change(screen.getByLabelText('Peso combinado (g)'), {
      target: { value: '2,4' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar combinado' }))
    await waitFor(() =>
      expect(upsert.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ modelId: 'm1', supplierId: 's1' })
      )
    )
  })

  it('lê "2.357" como 2,357 g, recusa mais de um ponto e acima de 10 000 g', async () => {
    setup([specA])
    fireEvent.click(
      screen.getByRole('button', { name: 'Editar combinado de Fornecedor A' })
    )
    const field = () => screen.getByLabelText('Peso combinado (g)')
    const save = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Salvar combinado' }))
    fireEvent.change(field(), { target: { value: '1.2.3' } })
    save()
    expect(screen.getByRole('alert').textContent).toMatch(/Número inválido/)
    fireEvent.change(field(), { target: { value: '10.000,1' } })
    save()
    expect(screen.getByRole('alert').textContent).toMatch(/entre 0 e 10\.000/)
    expect(upsert.mutateAsync).not.toHaveBeenCalled()
    fireEvent.change(field(), { target: { value: '2.357' } })
    save()
    await waitFor(() =>
      expect(upsert.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ agreedWeightG: 2.357 })
        })
      )
    )
  })

  it('acima de 500 g por peça pede confirmação explícita', async () => {
    setup([specA])
    fireEvent.click(
      screen.getByRole('button', { name: 'Editar combinado de Fornecedor A' })
    )
    fireEvent.change(screen.getByLabelText('Peso combinado (g)'), {
      target: { value: '750' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar combinado' }))
    expect(upsert.mutateAsync).not.toHaveBeenCalled()
    expect(screen.getByText('Confirma 750 g por peça?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(upsert.mutateAsync).toHaveBeenCalled())
  })

  it.each([
    ['Peso combinado (g)', '0'],
    ['Tolerância de peso (%)', '100']
  ])(
    'combinado com %s = %s avisa que o peso nunca reprova antes de gravar',
    async (label, value) => {
      setup([specA])
      fireEvent.click(
        screen.getByRole('button', { name: 'Editar combinado de Fornecedor A' })
      )
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar combinado' }))
      expect(upsert.mutateAsync).not.toHaveBeenCalled()
      expect(
        screen.getByText('Com 0 g ou 100% o peso nunca reprova')
      ).toBeTruthy()
      fireEvent.click(
        screen.getByRole('button', { name: 'Gravar assim mesmo' })
      )
      await waitFor(() => expect(upsert.mutateAsync).toHaveBeenCalled())
    }
  )

  it('no aviso de peso que nunca reprova, Corrigir volta ao formulário sem gravar', () => {
    setup([specA])
    fireEvent.click(
      screen.getByRole('button', { name: 'Editar combinado de Fornecedor A' })
    )
    fireEvent.change(screen.getByLabelText('Peso combinado (g)'), {
      target: { value: '0' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar combinado' }))
    fireEvent.click(screen.getByRole('button', { name: 'Corrigir' }))
    expect(upsert.mutateAsync).not.toHaveBeenCalled()
    expect(
      screen.queryByText('Com 0 g ou 100% o peso nunca reprova')
    ).toBeNull()
  })

  it('adicionar fica desabilitado enquanto os fornecedores carregam, sem abrir o diálogo', () => {
    hooks.useGetSuppliers.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false
    })
    setup([specA])
    const add = screen.getByRole('button', {
      name: 'Adicionar combinado'
    }) as HTMLButtonElement
    expect(add.disabled).toBe(true)
    fireEvent.click(add)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('adicionar fica desabilitado se a lista de fornecedores deu erro ou não sobra fornecedor', () => {
    hooks.useGetSuppliers.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true
    })
    setup([specA])
    expect(
      (
        screen.getByRole('button', {
          name: 'Adicionar combinado'
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
  })

  it('sem fornecedor livre (todos já têm combinado): adicionar fica desabilitado, com a explicação, e não abre o diálogo', () => {
    hooks.useGetSuppliers.mockReturnValue({
      data: [{ id: 's1', name: { value: 'Fornecedor A' } }],
      isLoading: false,
      isError: false
    })
    setup([specA])
    const add = screen.getByRole('button', {
      name: 'Adicionar combinado'
    }) as HTMLButtonElement
    expect(add.disabled).toBe(true)
    expect(add.title).toBe('Todos os fornecedores já têm combinado.')
    fireEvent.click(add)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('editar um combinado que já nunca reprova (0 g ou 100%) avisa ao abrir', () => {
    setup([{ ...specA, agreedWeightG: 0 }])
    fireEvent.click(
      screen.getByRole('button', { name: 'Editar combinado de Fornecedor A' })
    )
    expect(screen.getByRole('status').textContent).toMatch(
      /faz o peso nunca reprovar/
    )
  })

  it('combinado normal abre sem esse aviso, e o campo de peso explica a vírgula', () => {
    setup([specA])
    fireEvent.click(
      screen.getByRole('button', { name: 'Editar combinado de Fornecedor A' })
    )
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByText(/Use vírgula para decimais/)).toBeTruthy()
  })

  it('remover pede confirmação', async () => {
    setup([specA])
    fireEvent.click(
      screen.getByRole('button', { name: 'Remover combinado de Fornecedor A' })
    )
    expect(remove.mutateAsync).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }))
    await waitFor(() =>
      expect(remove.mutateAsync).toHaveBeenCalledWith({
        modelId: 'm1',
        supplierId: 's1'
      })
    )
  })

  it('revendedora não vê a seção nem chama as APIs', () => {
    role.value = 'RESELLER'
    setup([specA])
    expect(screen.queryByText('Combinado por fornecedor')).toBeNull()
    for (const hook of Object.values(hooks)) expect(hook).not.toHaveBeenCalled()
  })

  it('carregando e erro', () => {
    setup(undefined, { isLoading: true })
    expect(screen.getByRole('status')).toBeTruthy()
  })
})
