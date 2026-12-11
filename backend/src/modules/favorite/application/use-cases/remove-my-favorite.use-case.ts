import { Injectable } from '@nestjs/common'
import { FavoriteTypeOrmRepository } from '@/shared/infra/persistence/typeorm/favorite/favorite.typeorm.repository'

@Injectable()
export class RemoveMyFavoriteUseCase {
  constructor(private readonly repository: FavoriteTypeOrmRepository) {}

  /** Idempotente: remover o que não existe (ou slug desconhecido) é ok. */
  async execute(principal: { sub: string }, slug: string): Promise<void> {
    const customerId = await this.repository.findCustomerId(principal.sub)
    if (!customerId) return
    await this.repository.remove(customerId, slug)
  }
}
