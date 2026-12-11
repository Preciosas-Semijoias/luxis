import { BadRequestException, Inject, Injectable } from '@nestjs/common'
import { BY_SLUGS_MAX } from '@/modules/catalog/application/dtos/catalog-query.dto'
import type { PublicCatalogBySlugsDto } from '@/modules/catalog/application/dtos/public-catalog.dto'
import { toPublicCatalogItem } from '@/modules/catalog/application/mappers/public-catalog.mapper'
import { resolveCatalogPromotions } from '@/modules/catalog/application/services/resolve-catalog-promotions'
import {
  CATALOG_QUERY_REPOSITORY,
  type CatalogQueryRepository
} from '@/modules/catalog/domain/repositories/catalog-query.repository'
import type { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

@Injectable()
export class ListCatalogBySlugsUseCase {
  constructor(
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly repository: CatalogQueryRepository,
    @Inject(PRICING_SERVICE)
    private readonly pricing: Pick<PricingService, 'resolveForCatalog'>
  ) {}

  /**
   * Mesma visibilidade, preço e promoção do catálogo (mesma consulta e mesmo
   * mapeamento). O que não está à venda — inexistente, rascunho, arquivado,
   * sem foto ou sem estoque — vai igual para `missing` (não revela qual).
   */
  async execute(slugs: string[]): Promise<PublicCatalogBySlugsDto> {
    if (slugs.length > BY_SLUGS_MAX) {
      throw new BadRequestException(`No máximo ${BY_SLUGS_MAX} slugs`)
    }
    const wanted = [...new Set(slugs)]
    const valid = wanted.filter((s) => s.length <= 80 && SLUG.test(s))
    const rows = await this.repository.findBySlugs(valid)
    const found = new Set(rows.map((r) => r.slug))
    // Slug que não é mais o vivo pode ser de uma peça renomeada ou unida a outra:
    // segue o histórico (favoritos antigos) em vez de dizer que saiu do catálogo.
    const renamed: Record<string, string> = {}
    const seen = new Set(rows.map((r) => r.modelId))
    for (const { formerSlug, row } of await this.repository.findByFormerSlugs(
      valid.filter((s) => !found.has(s))
    )) {
      renamed[formerSlug] = row.slug
      if (seen.has(row.modelId)) continue
      seen.add(row.modelId)
      rows.push(row)
    }
    const promotions = await resolveCatalogPromotions(this.pricing, rows)
    return {
      items: rows.map((r) => toPublicCatalogItem(r, promotions.get(r.modelId))),
      missing: wanted.filter((s) => !found.has(s) && !(s in renamed)),
      renamed
    }
  }
}
