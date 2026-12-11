import { ApiProperty } from '@nestjs/swagger'
import { FavoritesSummaryDto } from '@/modules/favorite/application/dtos/favorite.dto'
import { Category } from '@/modules/category/domain/entities/category.entity'

/** Item da listagem do admin: a categoria mais a soma de favoritos dos seus modelos (só admin). */
export class CategoryListItemDto extends Category {
  @ApiProperty({
    type: FavoritesSummaryDto,
    required: false,
    description: 'Só para administradores; ausente para os demais perfis'
  })
  favorites?: FavoritesSummaryDto
}
