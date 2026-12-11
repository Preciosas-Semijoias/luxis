'use client'

import { useTranslations } from 'next-intl'
import type { OrderDetailItemDto } from '@/api/model'
import { useFormatters } from '@/lib/use-formatters'

/**
 * Situação de preço de uma linha do pedido: item de promoção mostra o nome da
 * promoção e o preço base riscado; quando o pedido tem outra linha do mesmo
 * modelo (o que passou do limite), a linha sem promoção vira "preço normal".
 * Linha comum, sem par, não mostra nada.
 */
export function OrderItemPromo({
  item,
  items
}: {
  item: Pick<
    OrderDetailItemDto,
    'productModelId' | 'promotion' | 'basePrice' | 'unitPrice'
  >
  items: Pick<OrderDetailItemDto, 'productModelId'>[]
}) {
  const t = useTranslations('OrderItemPromo')
  const f = useFormatters()
  if (item.promotion) {
    const showBase =
      item.basePrice != null &&
      Number(item.basePrice) !== Number(item.unitPrice)
    return (
      <p
        data-testid="item-promo"
        className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs"
      >
        <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 font-medium">
          {t('badge', { name: item.promotion.name })}
        </span>
        {showBase && item.basePrice != null && (
          <span className="text-muted-foreground tabular">
            {t('was')} <s>{f.currency(item.basePrice)}</s>
          </span>
        )}
      </p>
    )
  }
  const pair =
    items.filter((i) => i.productModelId === item.productModelId).length > 1
  if (!pair) return null
  return (
    <p
      data-testid="item-regular"
      className="text-muted-foreground text-xs font-medium"
    >
      {t('regular')}
    </p>
  )
}
