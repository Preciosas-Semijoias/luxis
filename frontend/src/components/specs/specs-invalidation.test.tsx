import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import pt from '@/messages/pt.json'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
// O que se testa é o hook de specs com um QueryClient real; só a chamada HTTP é trocada.
vi.mock('@/api/specs/specs', async () => {
  const { useMutation } = await import('@tanstack/react-query')
  const mutationHook =
    () =>
    ({ mutation }: { mutation?: Record<string, unknown> } = {}) =>
      useMutation({ mutationFn: async () => ({ data: {} }), ...mutation })
  const queryHook = () => () => ({ data: undefined })
  return {
    useUpsertModelSupplierSpec: mutationHook(),
    useDeleteModelSupplierSpec: mutationHook(),
    useUpsertBatchItemSpec: mutationHook(),
    useSetProductMeasuredWeight: mutationHook(),
    useOpenOutOfSpecOccurrences: mutationHook(),
    useListModelSupplierSpecs: queryHook(),
    useGetBatchItemSpecs: queryHook(),
    useGetModelSupplierComparison: queryHook()
  }
})

import {
  useDeleteModelSupplierSpec,
  useOpenOutOfSpecOccurrences,
  useSetProductMeasuredWeight,
  useUpsertBatchItemSpec,
  useUpsertModelSupplierSpec
} from '@/hooks/use-specs'

const EXPECTED = [
  ['specs'],
  ['quality'],
  ['products'],
  ['inventory'],
  ['batches'],
  ['product-models'],
  ['available-products-to-sell']
]

describe('mutações de specs invalidam o que depende delas', () => {
  it.each([
    ['upsert do combinado', useUpsertModelSupplierSpec],
    ['remoção do combinado', useDeleteModelSupplierSpec],
    ['conferência do item', useUpsertBatchItemSpec],
    ['peso por peça', useSetProductMeasuredWeight],
    ['ocorrência fora do combinado', useOpenOutOfSpecOccurrences]
  ])('%s', async (_name, useHook) => {
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="pt" messages={pt}>
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    )
    const { result } = renderHook(() => useHook(), { wrapper })
    await act(async () => {
      await (result.current.mutateAsync as (v: unknown) => Promise<unknown>)({})
    })
    const keys = spy.mock.calls
      .map(([filters]) => (filters as { queryKey?: unknown }).queryKey)
      .filter(Boolean)
    for (const key of EXPECTED) expect(keys).toContainEqual(key)
    // KPIs (chaves "kpi-*") entram por predicado.
    const predicate = spy.mock.calls
      .map(
        ([filters]) =>
          (filters as { predicate?: (q: unknown) => boolean }).predicate
      )
      .find(Boolean)
    expect(predicate?.({ queryKey: ['kpi-total-in-stock-products'] })).toBe(
      true
    )
    expect(predicate?.({ queryKey: ['batches'] })).toBe(false)
  })
})
