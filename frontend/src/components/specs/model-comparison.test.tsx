import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import pt from '@/messages/pt.json'

const { role, hooks } = vi.hoisted(() => ({
  role: { value: 'ADMIN' as string },
  hooks: { useModelComparison: vi.fn() }
}))
vi.mock('@/stores/use-auth-store', () => ({
  useAuthStore: (selector?: (state: unknown) => unknown) => {
    const state = { user: { role: role.value } }
    return selector ? selector(state) : state
  }
}))
vi.mock('@/hooks/use-specs', () => hooks)

import { ModelComparison } from '@/components/specs/model-comparison'

const rowA = {
  supplierId: 's1',
  supplierName: 'Fornecedor A',
  agreedWeightG: 2.5,
  agreedPlatingMilesimos: 3,
  agreedBaseMetal: 'BRASS',
  avgMeasuredWeightG: 2.3,
  weightDeviationPct: -8,
  avgAbsWeightDeviationPct: 9,
  itemsConferred: 2,
  itemsOutOfSpec: 1,
  outOfSpecOccurrences: 3
}
const rowB = {
  ...rowA,
  supplierId: 's2',
  supplierName: 'Fornecedor B',
  agreedBaseMetal: null,
  avgMeasuredWeightG: null,
  weightDeviationPct: null,
  avgAbsWeightDeviationPct: null,
  itemsConferred: 0,
  itemsOutOfSpec: 0,
  outOfSpecOccurrences: 0
}

function setup(
  data: unknown[] | undefined,
  extra: Record<string, unknown> = {}
) {
  hooks.useModelComparison.mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    ...extra
  })
  render(
    <NextIntlClientProvider locale="pt" messages={pt}>
      <ModelComparison modelId="m1" />
    </NextIntlClientProvider>
  )
}

describe('ModelComparison', () => {
  beforeEach(() => {
    role.value = 'ADMIN'
    hooks.useModelComparison.mockReset()
  })

  it('põe os fornecedores lado a lado e marca "sem dado" onde falta', () => {
    setup([rowA, rowB])
    const table = screen.getByRole('table')
    const header = screen.getAllByRole('columnheader').map((c) => c.textContent)
    expect(header).toEqual(['', 'Fornecedor A', 'Fornecedor B'])
    const line = (label: string) =>
      screen
        .getByRole('rowheader', { name: label })
        .closest('tr') as HTMLElement
    expect(line('Peso combinado').textContent).toContain('2,5 g')
    expect(line('Peso médio pesado').textContent).toContain('2,3 g')
    expect(line('Peso médio pesado').textContent).toContain('sem dado')
    expect(line('Desvio de peso').textContent).toContain('−8%')
    expect(line('Desvio absoluto de peso').textContent).toContain('9%')
    expect(line('Itens conferidos').textContent).toContain('2')
    expect(line('Itens fora do combinado').textContent).toContain('1')
    expect(line('Ocorrências fora do combinado').textContent).toContain('3')
    expect(table).toBeTruthy()
  })

  it('sem fornecedor mostra o estado vazio', () => {
    setup([])
    expect(
      screen.getByText('Nenhum fornecedor com combinado ou lote deste modelo.')
    ).toBeTruthy()
  })

  it('erro oferece tentar de novo', () => {
    const refetch = vi.fn()
    setup(undefined, { isError: true, refetch })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('revendedora não vê a seção nem chama a API', () => {
    role.value = 'RESELLER'
    setup([rowA])
    expect(screen.queryByText('Comparar fornecedores')).toBeNull()
    expect(hooks.useModelComparison).not.toHaveBeenCalled()
  })
})
