import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import pt from '@/messages/pt.json'

const { toast, result } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  result: { value: { opened: [] as unknown[], skipped: [] as unknown[] } }
}))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/api/specs/specs', async () => {
  const { useMutation } = await import('@tanstack/react-query')
  return {
    useOpenOutOfSpecOccurrences: ({
      mutation
    }: {
      mutation?: Record<string, unknown>
    } = {}) =>
      useMutation({
        mutationFn: async () => ({ data: result.value }),
        ...mutation
      }),
    useUpsertModelSupplierSpec: () => ({}),
    useDeleteModelSupplierSpec: () => ({}),
    useUpsertBatchItemSpec: () => ({}),
    useSetProductMeasuredWeight: () => ({}),
    useListModelSupplierSpecs: () => ({}),
    useGetBatchItemSpecs: () => ({}),
    useGetModelSupplierComparison: () => ({})
  }
})

import { useOpenOutOfSpecOccurrences } from '@/hooks/use-specs'

async function run() {
  const client = new QueryClient()
  const spy = vi.spyOn(client, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="pt" messages={pt}>
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
  const { result: hook } = renderHook(() => useOpenOutOfSpecOccurrences(), {
    wrapper
  })
  await act(async () => {
    await (hook.current.mutateAsync as (v: unknown) => Promise<unknown>)({})
  })
  return spy
}

describe('aviso ao abrir ocorrências fora do combinado', () => {
  beforeEach(() => vi.clearAllMocks())

  it('com opened vazio mostra aviso neutro, não o de sucesso, e ainda recarrega', async () => {
    result.value = { opened: [], skipped: [{}] }
    const spy = await run()
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledWith(
      'Nenhuma peça pôde ser aberta; veja os motivos.'
    )
    expect(spy).toHaveBeenCalled()
  })

  it('com falha inesperada em alguma peça avisa que o resultado é parcial, mesmo com abertas', async () => {
    result.value = { opened: [{}], skipped: [], failed: [{}] } as never
    const spy = await run()
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.warning).toHaveBeenCalledWith(
      'Algumas peças falharam ao abrir; veja a lista.'
    )
    expect(spy).toHaveBeenCalled()
  })

  it('com ao menos uma aberta mantém o aviso de sucesso', async () => {
    result.value = { opened: [{}], skipped: [] }
    await run()
    expect(toast.success).toHaveBeenCalledWith('Ocorrências abertas.')
    expect(toast.warning).not.toHaveBeenCalled()
  })
})
