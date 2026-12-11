import {
  QueryClient,
  QueryClientProvider,
  useMutation
} from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/lib/query-keys'
import { useUpdateOrderStatus } from './use-orders'

const { toastSuccess, toastError, mutationFn } = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  mutationFn: vi.fn()
}))

vi.mock('sonner', () => ({
  toast: { success: toastSuccess, error: toastError }
}))
vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string) => key
}))
// Só a chamada de rede é trocada: as opções (onMutate, rollback) são as reais.
vi.mock('@/api/orders/orders', () => ({
  useUpdateOrderStatus: (options: { mutation: object }) =>
    useMutation({ ...options.mutation, mutationFn }),
  useGetMyOrders: vi.fn(),
  useGetOrdersPage: vi.fn()
}))
vi.mock('@/api/admins-kpis-orders/admins-kpis-orders', () => ({
  useGetOrderKpiSummary: vi.fn(),
  useGetOrdersByReseller: vi.fn()
}))

const KEY = queryKeys.orders.my({ page: 1, limit: 20 })
const cached = (status: string) => ({
  status: 200,
  data: { total: 1, page: 1, limit: 20, items: [{ id: 'l1', status }] }
})

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  queryClient.setQueryData(KEY, cached('NEW'))
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const hook = renderHook(() => useUpdateOrderStatus(queryClient), { wrapper })
  const statusInCache = () =>
    (queryClient.getQueryData(KEY) as ReturnType<typeof cached>).data.items[0]
      .status
  return { queryClient, hook, statusInCache }
}

describe('useUpdateOrderStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('mostra o novo status antes da resposta do servidor', async () => {
    let resolve!: (v: unknown) => void
    mutationFn.mockReturnValue(new Promise((r) => (resolve = r)))
    const { hook, statusInCache } = setup()

    act(() => hook.result.current.mutate('l1', 'CONTACTED'))
    await waitFor(() => expect(statusInCache()).toBe('CONTACTED'))

    await act(async () => resolve({ status: 200, data: {} }))
  })

  it('volta ao status anterior e avisa quando o servidor recusa', async () => {
    mutationFn.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }))
    const { hook, statusInCache } = setup()

    act(() => hook.result.current.mutate('l1', 'CONTACTED'))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('error'))
    expect(statusInCache()).toBe('NEW')
  })

  it('409 mostra o aviso de conflito', async () => {
    mutationFn.mockRejectedValue(Object.assign(new Error('x'), { status: 409 }))
    const { hook } = setup()

    act(() => hook.result.current.mutate('l1', 'CONTACTED'))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('conflict'))
  })

  it('avisa que a cliente entrou na carteira ao contatar', async () => {
    mutationFn.mockResolvedValue({ status: 200, data: {} })
    const { hook } = setup()

    act(() => hook.result.current.mutate('l1', 'CONTACTED'))
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('portfolio'))
  })

  it('perdi não fala de carteira', async () => {
    mutationFn.mockResolvedValue({ status: 200, data: {} })
    const { hook } = setup()

    act(() => hook.result.current.mutate('l1', 'LOST'))
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('updated'))
  })

  it('a administração pode suprimir o aviso de carteira (order sem revendedora)', async () => {
    mutationFn.mockResolvedValue({ status: 200, data: {} })
    const { hook } = setup()

    act(() =>
      hook.result.current.mutate('l1', 'CONTACTED', { portfolio: false })
    )
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('updated'))
  })

  it('recarrega a lista de clientes ao entrar na carteira', async () => {
    mutationFn.mockResolvedValue({ status: 200, data: {} })
    const { hook, queryClient } = setup()
    const spy = vi.spyOn(queryClient, 'invalidateQueries')

    act(() => hook.result.current.mutate('l1', 'CONTACTED'))
    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith({
        queryKey: queryKeys.customers.all()
      })
    )
  })
})
