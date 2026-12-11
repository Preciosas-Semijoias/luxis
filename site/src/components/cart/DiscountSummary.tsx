import { useTranslations } from 'next-intl'
import type { CartQuoteDto } from '@/api/model'
import { cn } from '../ui/cn'
import { formatPrice } from '../../app/_lib/price'

// Subtotal, uma linha por regra aplicada (nome e "− R$ x") e total, sempre os
// valores do servidor. `loading` esmaece os números enquanto recarrega.
export function DiscountSummary({
  quote,
  loading
}: {
  quote: Pick<CartQuoteDto, 'applied' | 'hints' | 'subtotal' | 'total'>
  loading: boolean
}) {
  const t = useTranslations('Cart')
  const nudges = quote.hints.filter(
    (hint) =>
      // dica com código é do cupom: aparece no campo do cupom, não aqui
      !hint.code &&
      (hint.kind === 'MISSING_TOTAL' || hint.kind === 'MISSING_ITEMS')
  )
  return (
    <div
      data-testid="discount-summary"
      aria-busy={loading}
      className="flex flex-col gap-2"
    >
      <dl
        className={cn(
          'flex flex-col gap-1 transition-opacity',
          loading && 'opacity-50'
        )}
      >
        <div className="flex justify-between gap-4">
          <dt>{t('summary.subtotal')}</dt>
          <dd>{formatPrice(quote.subtotal)}</dd>
        </div>
        {quote.applied.map((rule) => (
          <div
            key={rule.ruleId}
            className="flex justify-between gap-4 text-primary"
          >
            <dt>{rule.name}</dt>
            <dd>{t('summary.minus', { price: formatPrice(rule.discount) })}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 text-lg font-semibold">
          <dt>{t('summary.total')}</dt>
          <dd>{formatPrice(quote.total)}</dd>
        </div>
      </dl>
      {nudges.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-muted">
          {nudges.slice(0, 2).map((hint) => (
            <li key={`${hint.kind}-${hint.missingCents ?? hint.missingItems}`}>
              {hint.kind === 'MISSING_TOTAL'
                ? t('nudge.missingTotal', {
                    price: formatPrice(
                      ((hint.missingCents ?? 0) / 100).toFixed(2)
                    )
                  })
                : t('nudge.missingItems', { count: hint.missingItems ?? 0 })}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
