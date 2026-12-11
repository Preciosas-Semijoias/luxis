import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { ForbiddenException, Inject, Injectable } from '@nestjs/common'
import { GetAllProductModelStrategy } from '@/modules/product-model/application/use-cases/get-all/strategies/get-all-product-model.strategy'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { FavoriteCountsService } from '@/modules/favorite/application/services/favorite-counts.service'
import { toFavoritesSummary } from '@/modules/favorite/application/dtos/favorite.dto'
import { ProductModelListItemDto } from '@/modules/product-model/application/dtos/product-model-list-item.dto'
import { toPublicPromotion } from '@/modules/catalog/application/mappers/public-catalog.mapper'
import type { PricingService } from '@/modules/pricing/application/services/pricing.service'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'
import { Role } from '@/modules/user/domain/enums/user-role.enum'

@Injectable()
export class GetAllProductModelAdminStrategy
  implements GetAllProductModelStrategy
{
  constructor(
    @Inject('ProductModelRepository')
    private readonly productModelRepository: ProductModelRepository,
    private readonly favoriteCounts: FavoriteCountsService,
    @Inject(PRICING_SERVICE)
    private readonly pricing: Pick<PricingService, 'resolveForCatalog'>
  ) {}

  async execute(user: UserPayload): Promise<ProductModelListItemDto[]> {
    if (user.role !== Role.ADMIN) {
      throw new ForbiddenException('Only admin can use this strategy')
    }

    const models = await this.productModelRepository.findAll()
    // Uma contagem em lote para a lista toda (um GROUP BY por tabela, sem N+1).
    const counts = await this.favoriteCounts.countByModelIds(
      models.map((m) => m.id)
    )
    // Promoção vigente de todos os modelos numa só leitura (como a vitrine).
    const promotions = await this.pricing.resolveForCatalog(
      models
        .filter((m) => Number(m.suggestedPrice.getValue()) > 0)
        .map((m) => ({
          modelId: m.id,
          categoryId: m.categoryId,
          basePrice: Number(m.suggestedPrice.getValue()).toFixed(2)
        }))
    )
    return models.map((model) =>
      Object.assign(model, {
        favorites: toFavoritesSummary(counts.get(model.id)),
        promotion: toPublicPromotion(promotions.get(model.id))
      })
    )
  }
}
