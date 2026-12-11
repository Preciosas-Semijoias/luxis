import type { UUID } from 'crypto'
import type { CatalogItemRow } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import type { PricingService } from '@/modules/pricing/application/services/pricing.service'
import type { PriceResolution } from '@/modules/promotion/domain/promotion.types'

/**
 * Promoção de cada item da vitrine, numa única leitura (`resolveForCatalog`
 * recebe todos os modelos da página). Modelo sem preço > 0 não entra: não ganha
 * promoção. Só chegam aqui modelos visíveis (a consulta do catálogo já filtra).
 */
export async function resolveCatalogPromotions(
  pricing: Pick<PricingService, 'resolveForCatalog'>,
  rows: CatalogItemRow[]
): Promise<Map<UUID, PriceResolution>> {
  const models = rows
    .filter((r) => Number(r.suggestedPrice) > 0)
    .map((r) => ({
      modelId: r.modelId,
      categoryId: r.categoryId as UUID,
      basePrice: Number(r.suggestedPrice).toFixed(2)
    }))
  if (models.length === 0) return new Map()
  return pricing.resolveForCatalog(models)
}
