'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'
import type { PublicCatalogPromotionDto } from '@/api/model'
import { isPromotionLive } from '@/lib/promotion'
import { formatPrice } from '../../app/_lib/price'
import { PromoBadge } from './PromoBadge'
import { PromoTimer } from './PromoTimer'

// Bloco de preço. Com promoção vigente: no cartão (size=card) só base riscado e
// promocional; na página da peça (size=page) também selo, "de"/"por", prazo e,
// havendo limite, "restam N". Sem promoção, esgotada
// (restam 0) ou vencida: só o preço normal. O `remaining` pode estar atrasado
// alguns minutos (cache): nunca é apresentado como contagem em tempo real.
export function PromoPrice({
  price,
  promotion,
  size = 'card'
}: {
  price: string
  promotion: PublicCatalogPromotionDto | null | undefined
  size?: 'card' | 'page'
}) {
  const t = useTranslations('Promotion')
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => setNow(Date.now()), [])
  const expire = useCallback(() => setNow(Date.now()), [])
  const big = size === 'page'

  if (!isPromotionLive(promotion, now)) {
    return (
      <p
        className={
          big
            ? 'text-3xl font-medium'
            : 'mt-auto text-lg font-medium text-primary'
        }
      >
        {formatPrice(price)}
      </p>
    )
  }
  const remaining = promotion.remaining
  // Cartão da vitrine: só os preços. Selo, prazo e "restam" ficam na página da peça.
  if (!big) {
    return (
      // Contêiner: com pouco espaço o texto diminui e, se ainda não couber, o
      // preço riscado some (o promocional nunca é cortado).
      <div className="@container">
        <div className="flex items-center gap-2 whitespace-nowrap @max-[10rem]:gap-1">
          <span className="text-sm text-muted @max-[13rem]:text-xs @max-[10rem]:text-[0.625rem] @max-[6.5rem]:hidden">
            <s>{formatPrice(price)}</s>
          </span>
          <p className="text-lg font-semibold text-primary @max-[13rem]:text-base @max-[10rem]:text-sm">
            {formatPrice(promotion.price)}
          </p>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1.5">
      <PromoBadge />
      <p className="text-sm text-muted">
        {t('was')} <s>{formatPrice(price)}</s>
      </p>
      <p className="text-3xl font-semibold text-primary">
        <span className="mr-1 text-sm font-normal text-muted">{t('now')}</span>
        {formatPrice(promotion.price)}
      </p>
      <PromoTimer endsAt={promotion.endsAt} onExpire={expire} />
      {remaining !== null && (
        <>
          <p className="text-sm font-medium">
            {t('remaining', { count: remaining })}
          </p>
          <p className="text-xs text-muted">{t('remainingNote')}</p>
        </>
      )}
    </div>
  )
}
