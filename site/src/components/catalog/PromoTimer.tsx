'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

const SECOND = 1000
const MINUTE = 60 * SECOND

// Contagem regressiva até `endsAt`. Só desenha depois de montar no navegador
// (servidor e primeira pintura saem vazios: sem hidratação divergente).
// Atualiza a cada minuto e, no último minuto, a cada segundo; some ao zerar.
export function PromoTimer({
  endsAt,
  onExpire
}: {
  endsAt: string
  onExpire?: () => void
}) {
  const t = useTranslations('Promotion')
  const [left, setLeft] = useState<number | null>(null)

  useEffect(() => {
    const end = Date.parse(endsAt)
    if (!Number.isFinite(end)) return
    let timer: ReturnType<typeof setTimeout>
    let expired = false
    const tick = () => {
      const remaining = end - Date.now()
      if (remaining <= 0) {
        setLeft(0)
        if (!expired) onExpire?.()
        expired = true
        return
      }
      setLeft(remaining)
      const delay =
        remaining <= MINUTE ? SECOND : (remaining - MINUTE) % MINUTE || MINUTE
      timer = setTimeout(tick, delay)
    }
    tick()
    return () => clearTimeout(timer)
  }, [endsAt, onExpire])

  if (left === null || left <= 0) return null
  const totalMin = Math.floor(left / MINUTE)
  const days = Math.floor(totalMin / 1440)
  const hours = Math.floor((totalMin % 1440) / 60)
  const minutes = totalMin % 60
  const time =
    days > 0
      ? t('days', { d: days, h: hours })
      : hours > 0
        ? t('hours', { h: hours, m: minutes })
        : totalMin > 0
          ? t('minutes', { m: minutes })
          : t('seconds', { s: Math.ceil(left / SECOND) })
  return <p className="text-xs text-muted">{t('endsIn', { time })}</p>
}
