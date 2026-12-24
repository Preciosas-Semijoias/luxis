import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import type { UUID } from 'crypto'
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
export class GetCatalogItemUseCase {
  constructor(
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly repository: CatalogQueryRepository,
    @Inject(PRICING_SERVICE)
    private readonly pricing: Pick<PricingService, 'resolveForCatalog'>
  ) {}

  /** 404 igual para inexistente, não publicado ou indisponível (não revela qual). */
  async execute(
    slug: string,
    resellerId?: UUID
  ): Promise<PublicCatalogItemDto> {
    const row = await this.repository.findBySlug(slug, resellerId)
    if (!row) throw new NotFoundException('Product not found')
    const promotions = await resolveCatalogPromotions(this.pricing, [row])
    return toPublicCatalogItem(row, promotions.get(row.modelId))
  }
}
