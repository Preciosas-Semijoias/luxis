import { Inject, Injectable } from '@nestjs/common'
import type { UUID } from 'crypto'
import type { PublicCatalogCategoryDto } from '@/modules/catalog/application/dtos/public-catalog.dto'
import { toPublicCategory } from '@/modules/catalog/application/mappers/public-catalog.mapper'
import {
  CATALOG_QUERY_REPOSITORY,
  type CatalogQueryRepository
} from '@/modules/catalog/domain/repositories/catalog-query.repository'

@Injectable()
export class ListPublicCategoriesUseCase {
  constructor(
    @Inject(CATALOG_QUERY_REPOSITORY)
    private readonly repository: CatalogQueryRepository
  ) {}

  async execute(resellerId?: UUID): Promise<PublicCatalogCategoryDto[]> {
    const rows = await this.repository.listCategories(resellerId)
    return rows.map(toPublicCategory)
  }
}
