import type { ReactNode } from 'react'
import { BRAND } from '@/lib/brand'

/** Símbolo da marca no topo do menu; sem logo próprio, usa o ícone recebido. */
export function BrandMark({
  logo = BRAND.logo,
  children
}: {
  logo?: string | null
  children: ReactNode
}) {
  if (!logo) return children
  return (
    <div className="flex aspect-square size-8 items-center justify-center rounded-lg border bg-white">
      <img src={logo} alt="" width={26} height={26} />
    </div>
  )
}
