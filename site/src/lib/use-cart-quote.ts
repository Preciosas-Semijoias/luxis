'use client'

import { useEffect, useRef, useState } from 'react'
import type { CartQuoteDto } from '@/api/model'
import { API_BASE } from '@/lib/account-api'
import type { CartItem } from '@/lib/cart'

export const QUOTE_DEBOUNCE_MS = 300

export type CartQuote = CartQuoteDto & {
  // cupom enviado nesta cotação (para saber se a resposta ainda vale)
  forCoupon: string | null
}

export type CartQuoteState = {
  // última cotação boa (continua visível enquanto recarrega ou se a rede falhar)
  quote: CartQuote | null
  // consulta pendente (debounce ou requisição): mostrar valores esmaecidos
  loading: boolean
  // a última tentativa falhou: o valor mostrado pode estar desatualizado
  failed: boolean
}

const toCents = (value: string): number => Math.round(Number(value) * 100)

// Uma peça do carrinho pode virar várias linhas na cotação (a promoção com
// unidades limitadas divide o mesmo slug em promocional + normal): soma TODAS
// as linhas do slug, em centavos, para mostrar o total e o desconto da peça.
export function sumQuoteLines(
  lines: CartQuoteDto['lines'],
  slug: string
): { discount: string; lineTotal: string } | null {
  const own = lines.filter((line) => line.slug === slug)
  if (own.length === 0) return null
  const discount = own.reduce((sum, line) => sum + toCents(line.discount), 0)
  const total = own.reduce((sum, line) => sum + toCents(line.lineTotal), 0)
  return {
    discount: (discount / 100).toFixed(2),
    lineTotal: (total / 100).toFixed(2)
  }
}

export async function fetchCartQuote(
  items: CartItem[],
  coupon: string | null,
  signal: AbortSignal
): Promise<CartQuoteDto | null> {
  try {
    const response = await fetch(`${API_BASE}/cart/quote`, {
      method: 'POST',
      // credenciais: regras de primeira compra dependem da cliente logada
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        items: items.map(({ slug, quantity }) => ({ slug, quantity })),
        ...(coupon ? { coupon } : {})
      })
    })
    if (!response.ok) return null
    return (await response.json()) as CartQuoteDto
  } catch {
    return null
  }
}

// Cotação do servidor para o carrinho: espera ~300 ms de calma, cancela a
// requisição anterior e ignora resposta velha. Em falha mantém a última
// cotação boa e sinaliza `failed`.
export function useCartQuote(
  items: CartItem[],
  coupon: string | null,
  enabled = true
): CartQuoteState {
  const [state, setState] = useState<CartQuoteState>({
    quote: null,
    loading: false,
    failed: false
  })
  const key = JSON.stringify([
    items.map(({ slug, quantity }) => [slug, quantity]),
    coupon
  ])
  const latest = useRef(items)
  latest.current = items

  useEffect(() => {
    if (!enabled) return
    const current = latest.current
    if (current.length === 0) {
      setState({ quote: null, loading: false, failed: false })
      return
    }
    setState((prev) => ({ ...prev, loading: true }))
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const data = await fetchCartQuote(current, coupon, controller.signal)
      if (controller.signal.aborted) return
      if (data) {
        setState({
          quote: { ...data, forCoupon: coupon },
          loading: false,
          failed: false
        })
      } else {
        setState((prev) => ({ ...prev, loading: false, failed: true }))
      }
    }, QUOTE_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, enabled])

  return state
}
