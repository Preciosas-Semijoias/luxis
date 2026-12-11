import { Injectable } from '@nestjs/common'
import { FavoriteTypeOrmRepository } from '@/shared/infra/persistence/typeorm/favorite/favorite.typeorm.repository'

@Injectable()
export class ListMyFavoritesUseCase {
  constructor(private readonly repository: FavoriteTypeOrmRepository) {}

  /** Conta sem perfil ainda não tem favoritos no servidor: lista vazia. */
  async execute(principal: { sub: string }): Promise<{ slugs: string[] }> {
    const customerId = await this.repository.findCustomerId(principal.sub)
    if (!customerId) return { slugs: [] }
    return { slugs: await this.repository.list(customerId) }
  }
}
