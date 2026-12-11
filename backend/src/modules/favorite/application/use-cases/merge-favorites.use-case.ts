import { Injectable } from '@nestjs/common'
import { FavoritesProfileRequiredException } from '@/modules/favorite/application/favorite.exceptions'
import { FavoriteTypeOrmRepository } from '@/shared/infra/persistence/typeorm/favorite/favorite.typeorm.repository'

@Injectable()
export class MergeFavoritesUseCase {
  constructor(private readonly repository: FavoriteTypeOrmRepository) {}

  async execute(
    principal: { sub: string },
    body: { slugs: string[]; visitorId?: string }
  ): Promise<{ slugs: string[] }> {
    const customerId = await this.repository.findCustomerId(principal.sub)
    if (!customerId) throw new FavoritesProfileRequiredException()
    return {
      slugs: await this.repository.merge(customerId, body.slugs, body.visitorId)
    }
  }
}
