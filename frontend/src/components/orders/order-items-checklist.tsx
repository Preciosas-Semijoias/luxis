'use client'

import { useTranslations } from 'next-intl'
import type { OrderDetailItemDto } from '@/api/model'
import { OrderItemPromo } from '@/components/orders/order-item-promo'
import { Button } from '@/components/ui/button'
import { useFormatters } from '@/lib/use-formatters'

export type ItemAvailability = OrderDetailItemDto['availability']

/** Marcação por item: tocar no estado já marcado volta a "Não conferido". */
export function nextAvailability(
  current: ItemAvailability,
  chosen: 'HAVE' | 'MISSING'
): ItemAvailability {
  return current === chosen ? 'UNKNOWN' : chosen
}

const CHOICES = ['HAVE', 'MISSING'] as const

/**
 * Lista de itens do pedido com a conferência "Tenho" / "Não tenho". Item
 * faltante mostra quem tem a peça perto da cliente (só nome e unidades).
 */
export function OrderItemsChecklist({
  items,
  pendingItemId,
  disabled = false,
  onChange
}: {
  items: OrderDetailItemDto[]
  /** Item cuja marcação ainda espera o servidor (a proximidade chega com a resposta). */
  pendingItemId?: string | null
  disabled?: boolean
  onChange: (itemId: string, availability: ItemAvailability) => void
}) {
  const t = useTranslations('OrderDetail')
  const f = useFormatters()

  return (
    <ul className="divide-y">
      {items.map((item) => {
        const pending = pendingItemId === item.id
        return (
          <li key={item.id} className="flex flex-col gap-2 py-3">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium break-words">{item.name}</p>
                <p className="text-muted-foreground text-xs tabular">
                  {item.quantity}× {f.currency(item.unitPrice)}
                </p>
                <OrderItemPromo item={item} items={items} />
                {Number(item.discount) > 0 && (
                  <p
                    data-testid="item-rule-discount"
                    className="text-xs font-medium text-emerald-700 tabular dark:text-emerald-400"
                  >
                    {t('ruleDiscount', { value: f.currency(item.discount) })}
                  </p>
                )}
              </div>
              <span className="text-sm font-medium tabular">
                {f.currency(item.lineTotal)}
              </span>
            </div>

            <div
              role="group"
              aria-label={t('availabilityOf', { name: item.name })}
              className="grid grid-cols-2 gap-2"
            >
              {CHOICES.map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  size="sm"
                  data-availability={choice}
                  aria-pressed={item.availability === choice}
                  variant={item.availability === choice ? 'default' : 'outline'}
                  disabled={disabled}
                  className="min-h-11"
                  onClick={() =>
                    onChange(
                      item.id,
                      nextAvailability(item.availability, choice)
                    )
                  }
                >
                  {t(`availability.${choice}`)}
                </Button>
              ))}
            </div>
            {item.availability === 'UNKNOWN' && (
              <p className="text-muted-foreground text-xs">
                {t('availability.UNKNOWN')}
              </p>
            )}

            {item.availability === 'MISSING' && !pending && (
              <div className="bg-muted/40 rounded-md p-3 text-sm">
                {item.nearby.length === 0 ? (
                  <p className="text-muted-foreground">{t('nearbyEmpty')}</p>
                ) : (
                  <>
                    <p className="text-muted-foreground mb-1 text-[11px] font-semibold tracking-wider uppercase">
                      {t('nearbyTitle')}
                    </p>
                    <ul className="divide-y">
                      {item.nearby.map((holder) => (
                        <li
                          key={holder.resellerName}
                          className="flex items-center justify-between gap-3 py-1.5"
                        >
                          <span className="min-w-0 truncate font-medium">
                            {holder.resellerName}
                          </span>
                          <span className="text-muted-foreground tabular">
                            {t('nearbyUnits', { count: holder.units })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
