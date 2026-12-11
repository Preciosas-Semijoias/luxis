import { Injectable, NotFoundException } from '@nestjs/common'
import { FavoriteTypeOrmRepository } from '@/shared/infra/persistence/typeorm/favorite/favorite.typeorm.repository'
import {
  FavoritesLimitException,
  FavoritesProfileRequiredException
} from '@/modules/favorite/application/favorite.exceptions'

@Injectable()
export class AddMyFavoriteUseCase {
  constructor(private readonly repository: FavoriteTypeOrmRepository) {}

  /** Idempotente. 404 para slug desconhecido ou nunca publicado; 409 no 101º. */
  async execute(principal: { sub: string }, slug: string): Promise<void> {
    const customerId = await this.repository.findCustomerId(principal.sub)
    if (!customerId) throw new FavoritesProfileRequiredException()
    const result = await this.repository.add(customerId, slug)
    if (result === 'unknown') throw new NotFoundException('Product not found')
    if (result === 'limit') throw new FavoritesLimitException()
  }
}
