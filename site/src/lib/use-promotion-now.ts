'use client'

import { useEffect, useState } from 'react'

const MINUTE = 60_000

// Relógio das promoções na tela, no mesmo espírito do PromoTimer: `null` até
// montar (servidor e primeira pintura confiam no que veio da API, sem
// hidratação divergente) e depois a hora do navegador, atualizada no máximo a
// cada minuto e exatamente quando a próxima promoção da lista vence.
export function usePromotionNow(
  endsAts: (string | null | undefined)[]
): number | null {
  const [now, setNow] = useState<number | null>(null)
  const key = endsAts.filter(Boolean).join('|')

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = () => {
      const t = Date.now()
      setNow(t)
      const upcoming = key
        .split('|')
        .filter(Boolean)
        .map((iso) => Date.parse(iso))
        .filter((end) => Number.isFinite(end) && end > t)
      if (upcoming.length === 0) return
      timer = setTimeout(tick, Math.min(Math.min(...upcoming) - t + 50, MINUTE))
    }
    tick()
    return () => clearTimeout(timer)
  }, [key])

  return now
}
