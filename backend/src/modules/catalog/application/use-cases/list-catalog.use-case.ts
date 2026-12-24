import { Inject, Injectable } from '@nestjs/common'
import type { UUID } from 'crypto'
import type { CatalogQueryDto } from '@/modules/catalog/application/dtos/catalog-query.dto'
import type { PublicCatalogPageDto } from '@/modules/catalog/application/dtos/public-catalog.dto'
import { resolveCatalogPromotions } from '@/modules/catalog/application/services/resolve-catalog-promotions'
import { toPublicCatalogItem } from '@/modules/catalog/application/mappers/public-catalog.mapper'
import {
  CATALOG_QUERY_REPOSITORY,
  type CatalogQueryRepository
} from '@/modules/catalog/domain/repositories/catalog-query.repository'
import type { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'

@Injectable()
export class ListCatalogUseCase {
  constructor(
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly repository: CatalogQueryRepository,
    @Inject(PRICING_SERVICE)
    private readonly pricing: Pick<PricingService, 'resolveForCatalog'>
  ) {}

  async execute(
    query: Pick<CatalogQueryDto, 'page' | 'limit'> &
      Partial<Pick<CatalogQueryDto, 'category' | 'q' | 'campaign'>>,
    resellerId?: UUID
  ): Promise<PublicCatalogPageDto> {
    const { items, total } = await this.repository.list({
      categoryId: query.category,
      q: query.q?.trim() || undefined,
      campaignSlug: query.campaign?.trim() || undefined,
      campaignNow: new Date(),
      resellerId,
      page: query.page,
      limit: query.limit
    })
    const promotions = await resolveCatalogPromotions(this.pricing, items)
    return {
      items: items.map((i) =>
        toPublicCatalogItem(i, promotions.get(i.modelId))
      ),
      total,
      page: query.page,
      limit: query.limit
    }
  }
}
