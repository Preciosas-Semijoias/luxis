'use client'

import { tagOf } from '@/lib/serial'
import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import {
  Boxes,
  Gem,
  Hourglass,
  Percent,
  ShoppingBag,
  Users
} from 'lucide-react'
import { KpiChart, KpiList, KpiStat } from '@/components/kpi/kpi'
import { KpiStrip } from '@/components/kpi/kpi-strip'
import { useKpiFormat, useNow } from '@/components/kpi/use-kpi-format'
import { useGetCategories } from '@/hooks/use-categories'
import {
  useCurrentInventory,
  useLongestTimeInInventory,
  useStaleStockByModel,
  useTotalProductsInStockForMoreThanXDays
} from '@/hooks/use-kpis'
import { useProductsSummaryByCategory } from '@/hooks/use-products'
import { useSalesSummary } from '@/hooks/use-sales'
import {
  stockByCategoryFromCategorySummary,
  stockMetricsFromSummary,
  daysBetween
} from '@/lib/kpi/metrics'
import {
  EMPTY_SALES_SUMMARY,
  piecesSoldFromSummary
} from '@/lib/kpi/summary-metrics'

const STALLED_DAYS = 30

/** Produtos (admin): valor em estoque por categoria, com revendedoras, parados, margem e vendidas. */
export function ProductsKpis() {
  const t = useTranslations('PageKpis')
  const f = useKpiFormat()
  const summary = useProductsSummaryByCategory()
  const categories = useGetCategories()
  const stalledTotal = useTotalProductsInStockForMoreThanXDays(STALLED_DAYS)
  const stalled = useStaleStockByModel(STALLED_DAYS)
  const isLoading = summary.isLoading || categories.isLoading

  const m = useMemo(
    () => stockMetricsFromSummary(summary.data ?? []),
    [summary.data]
  )
  const chart = useMemo(
    () =>
      stockByCategoryFromCategorySummary(
        summary.data ?? [],
        categories.data ?? []
      ).map((r) => ({ label: r.label, value: r.value })),
    [summary.data, categories.data]
  )
  const stalledItems = useMemo(
    () =>
      (stalled.data ?? []).map((g) => ({
        id: g.modelId,
        label: g.modelName,
        hint: f.currency(Number(g.value)),
        value: t('units.pieces', { count: g.count })
      })),
    [stalled.data, f, t]
  )
  const stalledCount =
    stalledTotal.data ??
    (stalled.data ?? []).reduce((acc, g) => acc + g.count, 0)

  return (
    <KpiStrip
      id="products-admin"
      highlight={
        <KpiChart
          icon={Gem}
          title={t('products.stock.title')}
          description={t('products.stock.description')}
          info={t('products.stock.info')}
          value={f.currency(m.stockValue)}
          hint={t('products.stock.hint', {
            count: m.inStock,
            cost: f.currency(m.stockCost)
          })}
          data={chart}
          variant="bar"
          formatValue={(v) => t('units.pieces', { count: v })}
          isLoading={isLoading}
        />
      }
    >
      <KpiStat
        icon={Users}
        hint={t('products.assigned.hint')}
        info={t('products.assigned.info')}
        value={f.number(m.assigned)}
        sub={f.currency(m.assignedValue)}
        isLoading={isLoading}
      />
      <KpiStat
        icon={Hourglass}
        hint={t('products.stalled.hint', { days: STALLED_DAYS })}
        value={f.number(stalledCount)}
        sub={t('products.stalled.sub')}
        isLoading={stalledTotal.isLoading && stalled.isLoading}
        detailsLabel={t('products.stalled.title')}
        details={
          <KpiList
            icon={Hourglass}
            title={t('products.stalled.title')}
            description={t('products.stalled.description', {
              count: stalledCount,
              days: STALLED_DAYS
            })}
            info={t('products.stalled.info', { days: STALLED_DAYS })}
            items={stalledItems}
            isLoading={stalled.isLoading}
          />
        }
      />
      <KpiStat
        icon={Percent}
        hint={t('products.margin.hint')}
        info={t('products.margin.info')}
        value={f.percent(m.margin)}
        sub={t('products.margin.sub', {
          value: f.currency(m.stockValue - m.stockCost)
        })}
        isLoading={isLoading}
      />
      <KpiStat
        icon={ShoppingBag}
        hint={t('products.sold.hint')}
        info={t('products.sold.info')}
        value={f.number(m.sold)}
        sub={t('products.sold.sub', {
          total: (summary.data ?? []).reduce((acc, r) => acc + r.count, 0)
        })}
        isLoading={isLoading}
      />
    </KpiStrip>
  )
}

/** Estoque da revendedora: valor por categoria, peças, modelos e a peça mais antiga. */
export function InventoryKpis() {
  const t = useTranslations('PageKpis')
  const f = useKpiFormat()
  const now = useNow()
  const summary = useProductsSummaryByCategory()
  const categories = useGetCategories()
  const inventory = useCurrentInventory()
  const longest = useLongestTimeInInventory()
  const sales = useSalesSummary()
  const sold = useMemo(
    () => piecesSoldFromSummary(sales.data ?? EMPTY_SALES_SUMMARY, now),
    [sales.data, now]
  )
  const isLoading = summary.isLoading || categories.isLoading

  // Na revendedora, o resumo já é só do estoque dela; "em mãos" = ASSIGNED.
  const stock = useMemo(
    () => stockMetricsFromSummary(summary.data ?? []),
    [summary.data]
  )
  const value = stock.assignedValue
  const chart = useMemo(
    () =>
      stockByCategoryFromCategorySummary(
        summary.data ?? [],
        categories.data ?? [],
        'ASSIGNED'
      ).map((r) => ({ label: r.label, value: r.value })),
    [summary.data, categories.data]
  )
  const modelItems = useMemo(
    () =>
      [...(inventory.data ?? [])]
        .sort((a, b) => b.quantity - a.quantity)
        .map((model) => ({
          id: model.modelId,
          label: model.modelName,
          hint: f.currency(
            model.products?.reduce(
              (acc, product) => acc + (Number(product.salePrice) || 0),
              0
            )
          ),
          value: t('units.pieces', { count: model.quantity })
        })),
    [inventory.data, f, t]
  )
  const oldest = useMemo(
    () =>
      (longest.data ?? [])
        .filter((p) => p.dateAcquired)
        .map((p) => ({ ...p, days: daysBetween(p.dateAcquired, now) }))
        .sort((a, b) => b.days - a.days),
    [longest.data, now]
  )
  const modelsCount = inventory.data?.length ?? 0

  return (
    <KpiStrip
      id="inventory-reseller"
      highlight={
        <KpiChart
          icon={Gem}
          title={t('inventory.value.title')}
          description={t('inventory.value.description')}
          info={t('inventory.value.info')}
          value={f.currency(value)}
          hint={t('units.pieces', { count: stock.assigned })}
          data={chart}
          variant="bar"
          formatValue={(v) => t('units.pieces', { count: v })}
          isLoading={isLoading}
        />
      }
    >
      <KpiStat
        icon={ShoppingBag}
        hint={t('inventory.sold.hint')}
        info={t('inventory.sold.info')}
        value={f.number(sold.value)}
        sub={f.vsPrevious(sold.comparison)}
        trend={sold.comparison.trend}
        isLoading={sales.isLoading}
      />
      <KpiStat
        icon={Boxes}
        hint={t('inventory.models.hint')}
        value={f.number(modelsCount)}
        sub={t('inventory.models.sub')}
        isLoading={inventory.isLoading && isLoading}
        detailsLabel={t('inventory.models.title')}
        details={
          <KpiList
            icon={Boxes}
            title={t('inventory.models.title')}
            description={t('inventory.models.description')}
            info={t('inventory.models.info')}
            items={modelItems}
            isLoading={inventory.isLoading}
          />
        }
      />
      <KpiStat
        icon={Hourglass}
        hint={t('inventory.oldest.hint')}
        value={oldest[0] ? t('units.days', { count: oldest[0].days }) : '—'}
        sub={oldest[0]?.modelName}
        isLoading={longest.isLoading}
        detailsLabel={t('inventory.oldest.title')}
        details={
          <KpiList
            icon={Hourglass}
            title={t('inventory.oldest.title')}
            description={t('inventory.oldest.description')}
            info={t('inventory.oldest.info')}
            items={oldest.map((p) => ({
              id: p.id,
              label: p.modelName,
              hint: `${tagOf(p.serialNumber)} · ${f.currency(p.salePrice)}`,
              value: t('units.days', { count: p.days })
            }))}
            isLoading={longest.isLoading}
          />
        }
      />
    </KpiStrip>
  )
}
