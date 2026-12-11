import type { ProductModel } from '@/lib/api-types'
import type { ProductSummaryRow } from '@/lib/kpi/metrics'

export type CatalogIssue = {
  modelId: string
  name: string
  noPhoto: boolean
  noStock: boolean
}

export type CatalogHealth = {
  publishedCount: number
  issues: CatalogIssue[]
}

/**
 * Relatório de saúde do catálogo (R6): modelos publicados sem foto ou sem
 * unidade disponível (IN_STOCK/ASSIGNED). Calculado no cliente a partir da
 * lista de modelos e do resumo de estoque agregado no banco.
 */
export function catalogHealth(
  models: ProductModel[],
  summary: ProductSummaryRow[]
): CatalogHealth {
  const available = new Map<string, number>()
  for (const row of summary) {
    if (row.status === 'IN_STOCK' || row.status === 'ASSIGNED') {
      available.set(row.modelId, (available.get(row.modelId) ?? 0) + row.count)
    }
  }
  const published = models.filter((model) => model.publishedAt)
  const issues: CatalogIssue[] = []
  for (const model of published) {
    const noPhoto = (model.images?.length ?? 0) === 0
    const noStock = (available.get(model.id) ?? 0) === 0
    if (noPhoto || noStock) {
      issues.push({
        modelId: model.id,
        name: model.name.value,
        noPhoto,
        noStock
      })
    }
  }
  return { publishedCount: published.length, issues }
}
