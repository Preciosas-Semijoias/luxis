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
import {
  batchItem,
  outOfSpecItem,
  withinItem
} from '@/components/specs/fixtures'
import pt from '@/messages/pt.json'

const { role, hooks } = vi.hoisted(() => ({
  role: { value: 'ADMIN' as string },
  hooks: {
    useBatchItemSpecs: vi.fn(),
    useUpsertBatchItemSpec: vi.fn(),
    useSetProductMeasuredWeight: vi.fn(),
    useOpenOutOfSpecOccurrences: vi.fn()
  }
}))
vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: (selector?: (state: unknown) => unknown) => {
    const state = { user: { role: role.value } }
    return selector ? selector(state) : state
  }
}))
vi.mock('@/hooks/use-specs', () => hooks)
vi.mock('@/components/ui/select', async () =>
  (await import('@/test/native-select')).nativeSelectModule()
)

import { BatchItemSpecs } from '@/components/specs/batch-item-specs'

const pieces = [
  { id: 'p1', serialNumber: 'AN-001', modelId: 'm1' },
  { id: 'p2', serialNumber: 'AN-002', modelId: 'm1', measuredWeightG: '1.800' },
  { id: 'p3', serialNumber: 'BR-001', modelId: 'm2', measuredWeightG: '3.250' },
  { id: 'p4', serialNumber: 'AN-T01', modelId: 'm1', exchangeBorn: true }
]
const mutation = () => ({
  mutateAsync: vi.fn().mockResolvedValue({}),
  isPending: false
})

function setup(
  data: unknown[] | undefined,
  extra: Record<string, unknown> = {}
) {
  hooks.useBatchItemSpecs.mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    ...extra
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="pt" messages={pt}>
        <BatchItemSpecs
          batchId="b1"
          supplierName="Fornecedor A"
          pieces={pieces}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
}
const card = (model: string) =>
  screen.getByRole('heading', { name: model }).closest('li') as HTMLElement

describe('BatchItemSpecs', () => {
  let upsert: ReturnType<typeof mutation>
  let weigh: ReturnType<typeof mutation>
  let openOos: ReturnType<typeof mutation>
  beforeEach(() => {
    role.value = 'ADMIN'
    for (const hook of Object.values(hooks)) hook.mockReset()
    upsert = mutation()
    weigh = mutation()
    openOos = mutation()
    hooks.useUpsertBatchItemSpec.mockReturnValue(upsert)
    hooks.useSetProductMeasuredWeight.mockReturnValue(weigh)
    hooks.useOpenOutOfSpecOccurrences.mockReturnValue(openOos)
  })

  it('item conferido sem peças contáveis aparece no lote com o aviso, não some', () => {
    setup([batchItem({ modelName: 'Colar Rivière', pieceCount: 0 })])
    const item = card('Colar Rivière')
    expect(within(item).getByText(/Sem peças contáveis/)).toBeTruthy()
    expect(within(item).queryByText('0 peças')).toBeNull()
  })

  it('item sem registro mostra "Sem conferência" e nunca "Dentro do combinado"', () => {
    setup([batchItem()])
    const item = card('Anel Solitário')
    expect(within(item).getByText('Sem conferência')).toBeTruthy()
    expect(screen.queryByText('Dentro do combinado')).toBeNull()
    expect(screen.queryByText('Fora do combinado')).toBeNull()
    expect(within(item).queryByText(/^Peso: /)).toBeNull()
    expect(
      within(item).getByRole('button', { name: 'Registrar conferência' })
    ).toBeTruthy()
  })

  it('fora do combinado: badge, motivo por critério e "sem dado"', () => {
    setup([outOfSpecItem])
    const item = card('Anel Solitário')
    expect(within(item).getByText('Fora do combinado')).toBeTruthy()
    expect(within(item).getByText('Peso: fora')).toBeTruthy()
    expect(within(item).getByText('Banho: ok')).toBeTruthy()
    expect(within(item).getByText('Metal: sem dado')).toBeTruthy()
    expect(within(item).getByText('Laudo 7')).toBeTruthy()
    expect(within(item).getByText('−8%')).toBeTruthy()
  })

  it('dentro do combinado: badge e sem botão de ocorrência', () => {
    setup([withinItem])
    const item = card('Brinco Argola')
    expect(within(item).getByText('Dentro do combinado')).toBeTruthy()
    expect(within(item).getByText('Metal: ok')).toBeTruthy()
    expect(
      within(item).queryByRole('button', {
        name: 'Abrir ocorrência fora do combinado'
      })
    ).toBeNull()
  })

  it('o botão de ocorrência só existe para item fora do combinado', () => {
    setup([
      batchItem({ modelId: 'm3', modelName: 'Colar Rivière' }),
      withinItem,
      outOfSpecItem
    ])
    expect(
      screen.getAllByRole('button', {
        name: 'Abrir ocorrência fora do combinado'
      })
    ).toHaveLength(1)
    expect(
      within(card('Anel Solitário')).getByRole('button', {
        name: 'Abrir ocorrência fora do combinado'
      })
    ).toBeTruthy()
  })

  it('abrir ocorrência chama a API do item e mostra o resultado', async () => {
    openOos.mutateAsync.mockResolvedValue({
      data: {
        opened: [{ id: 'o1' }],
        skipped: [
          { productId: 'p2', serialNumber: 'AN-002', reason: 'IN_PENDING_SALE' }
        ]
      }
    })
    setup([outOfSpecItem])
    fireEvent.click(
      screen.getByRole('button', { name: 'Abrir ocorrência fora do combinado' })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Abrir ocorrências' }))
    await waitFor(() =>
      expect(openOos.mutateAsync).toHaveBeenCalledWith({
        batchId: 'b1',
        modelId: 'm1',
        data: {}
      })
    )
    expect(await screen.findByText('1 peça aberta')).toBeTruthy()
    expect(
      screen.getAllByText('AN-002').at(-1)?.closest('li')?.textContent
    ).toContain('está em venda pendente')
  })

  it('editar o combinado de item conferido pede confirmação antes de gravar', async () => {
    setup([outOfSpecItem])
    fireEvent.click(screen.getByRole('button', { name: 'Editar conferência' }))
    fireEvent.change(screen.getByLabelText('Peso combinado (g)'), {
      target: { value: '2,4' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar conferência' }))
    expect(upsert.mutateAsync).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Alterar combinado' }))
    await waitFor(() =>
      expect(upsert.mutateAsync).toHaveBeenCalledWith({
        batchId: 'b1',
        modelId: 'm1',
        data: expect.objectContaining({ agreedWeightG: 2.4 })
      })
    )
  })

  it('pesar uma peça grava só as peças daquele modelo e aceita remover (null)', async () => {
    setup([outOfSpecItem, withinItem])
    fireEvent.click(
      within(card('Anel Solitário')).getByRole('button', { name: 'Pesar peça' })
    )
    const options = within(screen.getByLabelText('Peça')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['', 'AN-001', 'AN-002'])
    fireEvent.change(screen.getByLabelText('Peça'), { target: { value: 'p2' } })
    fireEvent.click(
      screen.getByRole('button', { name: 'Remover peso próprio' })
    )
    await waitFor(() =>
      expect(weigh.mutateAsync).toHaveBeenCalledWith({
        productId: 'p2',
        data: { measuredWeightG: null }
      })
    )
  })

  it('lista, em cada item, as peças com peso próprio e o valor (só as do próprio item)', () => {
    setup([outOfSpecItem, withinItem])
    const anel = card('Anel Solitário')
    expect(within(anel).getByText('Peças com peso próprio')).toBeTruthy()
    expect(within(anel).getByText('AN-002')).toBeTruthy()
    expect(within(anel).getByText('1,8 g')).toBeTruthy()
    expect(within(anel).queryByText('AN-001')).toBeNull()
    expect(within(anel).queryByText('BR-001')).toBeNull()
    const brinco = card('Brinco Argola')
    expect(within(brinco).getByText('BR-001')).toBeTruthy()
    expect(within(brinco).getByText('3,25 g')).toBeTruthy()
  })

  it('remover o peso de uma peça da lista pede confirmação; confirmar manda null, voltar não grava', async () => {
    setup([outOfSpecItem, withinItem])
    const remove = () =>
      fireEvent.click(
        within(card('Anel Solitário')).getByRole('button', {
          name: 'Remover peso de AN-002'
        })
      )
    remove()
    expect(weigh.mutateAsync).not.toHaveBeenCalled()
    expect(screen.getByText(/Remover o peso próprio de AN-002/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(weigh.mutateAsync).not.toHaveBeenCalled()
    remove()
    fireEvent.click(screen.getByRole('button', { name: 'Remover peso' }))
    await waitFor(() =>
      expect(weigh.mutateAsync).toHaveBeenCalledWith({
        productId: 'p2',
        data: { measuredWeightG: null }
      })
    )
  })

  it('item sem peça com peso próprio não mostra a lista', () => {
    setup([batchItem({ modelId: 'm9', modelName: 'Colar Sem Peso' })])
    expect(screen.queryByText('Peças com peso próprio')).toBeNull()
  })

  it('peça nascida de troca não é oferecida para pesar', () => {
    setup([outOfSpecItem])
    fireEvent.click(screen.getByRole('button', { name: 'Pesar peça' }))
    const options = within(screen.getByLabelText('Peça')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).not.toContain('AN-T01')
  })

  it('revendedora não vê a seção nem chama as APIs', () => {
    role.value = 'RESELLER'
    setup([outOfSpecItem])
    expect(screen.queryByText('Conferência da chegada')).toBeNull()
    for (const hook of Object.values(hooks)) expect(hook).not.toHaveBeenCalled()
  })

  it('estados: carregando, erro com nova tentativa e vazio', () => {
    setup(undefined, { isLoading: true })
    expect(screen.getByRole('status')).toBeTruthy()
  })

  it('erro de carga oferece tentar de novo', () => {
    const refetch = vi.fn()
    setup(undefined, { isError: true, refetch })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('lote sem itens mostra o estado vazio', () => {
    setup([])
    expect(
      screen.getByText('Este lote não tem itens para conferir.')
    ).toBeTruthy()
  })
})
