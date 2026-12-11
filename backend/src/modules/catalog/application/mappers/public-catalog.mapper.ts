import type {
  PublicCatalogCategoryDto,
  PublicCatalogItemDto,
  PublicCatalogPromotionDto
} from '@/modules/catalog/application/dtos/public-catalog.dto'
import type { PriceResolution } from '@/modules/promotion/domain/promotion.types'
import type {
  CatalogCategoryRow,
  CatalogItemRow
} from '@/modules/catalog/domain/repositories/catalog-query.repository'

/** Promoção vigente no formato público (a mesma do catálogo), ou null. */
export const toPublicPromotion = (
  resolution?: PriceResolution
): PublicCatalogPromotionDto | null =>
  resolution?.promotionId && resolution.endsAt
    ? {
        price: resolution.unitPrice,
        endsAt: resolution.endsAt.toISOString(),
        remaining: resolution.remaining
      }
    : null

/** Único ponto que monta o DTO público: copia campo a campo (lista branca). */
export const toPublicCatalogItem = (
  row: CatalogItemRow,
  resolution?: PriceResolution
): PublicCatalogItemDto => ({
  slug: row.slug,
  name: row.name,
  description: row.description,
  // string decimal com 2 casas (o driver pode devolver number em alguns ambientes)
  // `price` é sempre o preço base; o preço promocional vai em `promotion`
  price: Number(row.suggestedPrice).toFixed(2),
  promotion: toPublicPromotion(resolution),
  category: { id: row.categoryId, name: row.categoryName },
  images: row.images.map((i) => ({
    url: i.url,
    alt: i.alt,
    focusX: i.focusX,
    focusY: i.focusY
  })),
  available: true,
  featured: row.featured
})

export const toPublicCategory = (
  row: CatalogCategoryRow
): PublicCatalogCategoryDto => ({ id: row.id, name: row.name })
