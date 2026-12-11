import { Inject, Injectable } from '@nestjs/common'
import type { PublicCatalogItemDto } from '@/modules/catalog/application/dtos/public-catalog.dto'
import { resolveCatalogPromotions } from '@/modules/catalog/application/services/resolve-catalog-promotions'
import { toPublicCatalogItem } from '@/modules/catalog/application/mappers/public-catalog.mapper'
import {
  CATALOG_QUERY_REPOSITORY,
  type CatalogQueryRepository
} from '@/modules/catalog/domain/repositories/catalog-query.repository'
import type { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'

@Injectable()
export class ListFeaturedCatalogUseCase {
  constructor(
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly repository: CatalogQueryRepository,
    @Inject(PRICING_SERVICE)
    private readonly pricing: Pick<PricingService, 'resolveForCatalog'>
  ) {}

  async execute(query: { limit: number }): Promise<PublicCatalogItemDto[]> {
    const rows = await this.repository.featured(query.limit)
    const promotions = await resolveCatalogPromotions(this.pricing, rows)
    return rows.map((r) => toPublicCatalogItem(r, promotions.get(r.modelId)))
  }
}
