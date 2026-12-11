// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCartQuote } from './use-cart-quote'

const quoteBody = (total: string) => ({
  lines: [],
  unavailable: [],
  applied: [],
  hints: [],
  subtotal: total,
  total
})
const ok = (total: string) => ({
  ok: true,
  status: 200,
  json: async () => quoteBody(total)
})

const fetchMock = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const A = [{ slug: 'a', quantity: 1 }]
const B = [{ slug: 'a', quantity: 2 }]

describe('useCartQuote', () => {
  it('espera 300 ms antes de consultar e manda itens e cupom', async () => {
    fetchMock.mockResolvedValue(ok('10.00'))
    const { result } = renderHook(() => useCartQuote(A, 'TESTE10'))
    expect(result.current.loading).toBe(true)
    await act(() => vi.advanceTimersByTimeAsync(299))
    expect(fetchMock).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/backend/public/v1/cart/quote')
    expect(init.credentials).toBe('same-origin')
    expect(JSON.parse(init.body)).toEqual({
      items: [{ slug: 'a', quantity: 1 }],
      coupon: 'TESTE10'
    })
    expect(result.current.quote?.total).toBe('10.00')
    expect(result.current.loading).toBe(false)
  })

  it('várias mudanças seguidas viram uma consulta só', async () => {
    fetchMock.mockResolvedValue(ok('20.00'))
    const { rerender } = renderHook(({ items }) => useCartQuote(items, null), {
      initialProps: { items: A }
    })
    await act(() => vi.advanceTimersByTimeAsync(200))
    rerender({ items: B })
    await act(() => vi.advanceTimersByTimeAsync(200))
    expect(fetchMock).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).items[0].quantity).toBe(
      2
    )
  })

  it('ignora resposta antiga que chega depois da nova', async () => {
    let resolveOld: (value: unknown) => void = () => undefined
    fetchMock
      .mockImplementationOnce(() => new Promise((r) => (resolveOld = r)))
      .mockResolvedValueOnce(ok('99.00'))
    const { result, rerender } = renderHook(
      ({ items }) => useCartQuote(items, null),
      { initialProps: { items: A } }
    )
    await act(() => vi.advanceTimersByTimeAsync(300))
    rerender({ items: B })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(result.current.quote?.total).toBe('99.00')
    await act(async () => resolveOld(ok('1.00')))
    expect(result.current.quote?.total).toBe('99.00')
  })

  it('falha de rede mantém a última cotação e marca o aviso', async () => {
    fetchMock.mockResolvedValueOnce(ok('10.00'))
    const { result, rerender } = renderHook(
      ({ items }) => useCartQuote(items, null),
      { initialProps: { items: A } }
    )
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(result.current.failed).toBe(false)
    fetchMock.mockRejectedValueOnce(new TypeError('offline'))
    rerender({ items: B })
    // enquanto recarrega, o valor anterior continua (sem piscar)
    expect(result.current.quote?.total).toBe('10.00')
    expect(result.current.loading).toBe(true)
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(result.current.quote?.total).toBe('10.00')
    expect(result.current.failed).toBe(true)
    expect(result.current.loading).toBe(false)
  })

  it('carrinho vazio não consulta e zera a cotação', async () => {
    const { result } = renderHook(() => useCartQuote([], null))
    await act(() => vi.advanceTimersByTimeAsync(500))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.current.quote).toBeNull()
    expect(result.current.loading).toBe(false)
  })
})
