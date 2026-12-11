import { Injectable } from '@nestjs/common'
import { FavoriteTypeOrmRepository } from '@/shared/infra/persistence/typeorm/favorite/favorite.typeorm.repository'

@Injectable()
export class SetAnonymousFavoriteUseCase {
  constructor(private readonly repository: FavoriteTypeOrmRepository) {}

  /** Nunca falha por slug: desconhecido ou teto de 100 não criam nada (sem enumeração). */
  async execute(
    slug: string,
    visitorId: string,
    active: boolean
  ): Promise<void> {
    await this.repository.setAnonymous(visitorId, slug, active)
  }
}
