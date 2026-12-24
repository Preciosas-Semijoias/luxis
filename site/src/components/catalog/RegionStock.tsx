'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { getRegionStock } from '@/lib/account-api'
import { useSession } from '../account/SessionProvider'

// "N peças na sua região": só para cliente logada, só a contagem (a API nunca
// devolve nomes) e escondido quando for 0 ou a consulta falhar.
export function RegionStock({ slug }: { slug: string }) {
  const t = useTranslations('Promotion')
  const { status } = useSession()
  const [units, setUnits] = useState(0)

  useEffect(() => {
    if (status !== 'authenticated') {
      setUnits(0)
      return
    }
    let alive = true
    getRegionStock(slug).then((res) => {
      const value = res.ok ? Number(res.data?.units) : 0
      if (alive) setUnits(Number.isFinite(value) && value > 0 ? value : 0)
    })
    return () => {
      alive = false
    }
  }, [status, slug])

  if (status !== 'authenticated' || units <= 0) return null
  return (
    <p data-general-only className="text-sm text-muted">
      {t('regionStock', { count: units })}
    </p>
  )
}
