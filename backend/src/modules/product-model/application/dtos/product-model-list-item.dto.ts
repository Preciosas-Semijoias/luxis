import { ApiProperty } from '@nestjs/swagger'
import { FavoritesSummaryDto } from '@/modules/favorite/application/dtos/favorite.dto'
import { PublicCatalogPromotionDto } from '@/modules/catalog/application/dtos/public-catalog.dto'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'

/** Item da listagem do admin: o modelo mais favoritos e promoção vigente (só admin). */
export class ProductModelListItemDto extends ProductModel {
  @ApiProperty({
    type: FavoritesSummaryDto,
    required: false,
    description: 'Só para administradores; ausente para os demais perfis'
  })
  favorites?: FavoritesSummaryDto

  @ApiProperty({
    type: PublicCatalogPromotionDto,
    required: false,
    nullable: true,
    description:
      'Promoção vigente do modelo (mesma resolução e formato do catálogo público: price, endsAt, remaining); null sem promoção. Só para administradores'
  })
  promotion?: PublicCatalogPromotionDto | null
}
