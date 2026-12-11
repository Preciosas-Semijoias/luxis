import type { UUID } from 'crypto'
import type { PriceResolution } from '@/modules/promotion/domain/promotion.types'

/** `PricingService` de vitrine sem nenhuma promoção (preço = base). */
export const noPromotionPricing = {
  resolveForCatalog: async (
    models: { modelId: UUID; basePrice: string }[]
  ): Promise<Map<UUID, PriceResolution>> =>
    new Map(
      models.map((m) => [
        m.modelId,
        {
          unitPrice: m.basePrice,
          basePrice: m.basePrice,
          promotionId: null,
          targetId: null,
          endsAt: null,
          remaining: null
        }
      ])
    )
}
