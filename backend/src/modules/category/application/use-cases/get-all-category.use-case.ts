import { Category } from '@/modules/category/domain/entities/category.entity'
import { CategoryRepository } from '@/modules/category/domain/repositories/category.repository'
import { CategoryListItemDto } from '@/modules/category/application/dtos/category-list-item.dto'
import { toFavoritesSummary } from '@/modules/favorite/application/dtos/favorite.dto'
import { FavoriteCountsService } from '@/modules/favorite/application/services/favorite-counts.service'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { Injectable, Inject } from '@nestjs/common'

@Injectable()
export class GetAllCategoryUseCase {
  constructor(
    @Inject('CategoryRepository')
    private readonly CategoryRepository: CategoryRepository,
    private readonly favoriteCounts: FavoriteCountsService
  ) {}

  /** Só o admin recebe o indicador de favoritos (soma por categoria, num único GROUP BY). */
  async execute(
    user?: UserPayload
  ): Promise<Category[] | CategoryListItemDto[]> {
    const categories = await this.CategoryRepository.findAll()
    if (user?.role !== Role.ADMIN) return categories
    const counts = await this.favoriteCounts.countByCategory()
    return categories.map((category) =>
      Object.assign(category, {
        favorites: toFavoritesSummary(counts.get(category.id))
      })
    )
  }
}
