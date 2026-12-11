'use client'

import { useTranslations } from 'next-intl'
import type { ModelPricesDto } from '@/api/model'
import { toCurrencyString } from '@/lib/form-guidance'
import { useFormatters } from '@/lib/use-formatters'
import {
  DetailList,
  DetailListItem
} from '@/components/data-table/detail-panel'

export type PriceRange = { min: number; max: number }

/** Faixa de preços das peças do modelo, ou null quando não há peça. */
export function priceRangeOf(data?: ModelPricesDto | null): PriceRange | null {
  if (!data || data.minPrice == null || data.maxPrice == null) return null
  return { min: data.minPrice, max: data.maxPrice }
}

export function priceRangeLabel(
  range: PriceRange | null,
  format: (value: number) => string
): string {
  if (!range) return '—'
  return range.min === range.max
    ? format(range.min)
    : `${format(range.min)} – ${format(range.max)}`
}

/** Uma linha por preço de venda distinto: preço, lotes, fornecedores e chegada. */
export function ModelPriceLines({ data }: { data: ModelPricesDto }) {
  const t = useTranslations('ModelsTable')
  const f = useFormatters()
  if (data.prices.length === 0) {
    return (
      <p className="text-muted-foreground py-6 text-center text-sm">
        {t('noPriceLines')}
      </p>
    )
  }
  return (
    <>
      {data.inStockCount === 0 && (
        <p className="text-muted-foreground pb-2 text-xs">
          {t('noStockPrices')}
        </p>
      )}
      <DetailList>
        {data.prices.map((line) => (
          <DetailListItem
            key={line.salePrice}
            title={f.currency(line.salePrice)}
            subtitle={t('priceLineSubtitle', {
              batches: line.batchCodes.join(', ') || '—',
              suppliers: line.suppliers.join(', ') || '—',
              date: f.date(line.lastArrivalAt)
            })}
            value={f.number(line.quantity)}
          />
        ))}
      </DetailList>
    </>
  )
}

/** Aviso (não bloqueia) quando o preço de tabela digitado sai da faixa das peças. */
export function PriceOutOfRangeWarning({
  value,
  range
}: {
  value: string | undefined
  range: PriceRange | null
}) {
  const t = useTranslations('ModelDialog')
  const f = useFormatters()
  const parsed = Number(toCurrencyString(value))
  if (!range || !value || !parsed) return null
  if (parsed >= range.min && parsed <= range.max) return null
  return (
    <p role="status" className="text-warning-foreground text-xs">
      {t('priceOutOfRange', { range: priceRangeLabel(range, f.currency) })}
    </p>
  )
}
