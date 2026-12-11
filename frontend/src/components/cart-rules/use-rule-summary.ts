import { useTranslations } from 'next-intl'
import type { CartRuleDto } from '@/api/model'
import { useFormatters } from '@/lib/use-formatters'

/** Uma frase com o que a regra faz ("10% de desconto no pedido", "Compre 2, leve 1"...). */
export function useRuleSummary() {
  const t = useTranslations('CartRules.summary')
  const f = useFormatters()
  const pct = (v: unknown) => f.number(Number(v))
  return (rule: Pick<CartRuleDto, 'kind' | 'params'>) => {
    const p = rule.params as Record<string, unknown>
    if (rule.kind === 'ORDER_DISCOUNT') {
      const tiers = Array.isArray(p.tiers) ? p.tiers.length : 0
      const base =
        p.discountKind === 'AMOUNT'
          ? t('orderAmount', { value: f.currency(p.value) })
          : t('orderPercent', { value: pct(p.value) })
      return tiers > 0 ? `${base} · ${t('tiers', { count: tiers })}` : base
    }
    if (rule.kind === 'BUY_X_GET_Y') {
      return t('bxgy', {
        buy: Number(p.buy),
        get: Number(p.get),
        percent: pct(p.percentOff ?? 100)
      })
    }
    const items = Array.isArray(p.items)
      ? (p.items as { quantity: number }[])
      : []
    return t('bundle', {
      count: items.reduce((s, i) => s + Number(i.quantity), 0),
      price: f.currency(p.bundlePrice)
    })
  }
}
