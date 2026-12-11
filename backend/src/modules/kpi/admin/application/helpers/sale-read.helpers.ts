// Helpers para SaleReadTypeormRepository
import { UUID } from 'crypto'
import { SaleReturnProductDto } from '@/modules/kpi/admin/application/dtos/sale/sale-return-product.dto'

export function buildProductMap(
  products: SaleReturnProductDto[]
): Map<UUID, SaleReturnProductDto> {
  const productMap = new Map<UUID, SaleReturnProductDto>()
  products.forEach((p) => productMap.set(p.productId, p))
  return productMap
}

/** Fragmento SQL: preços aplicados da venda (`alias`), por peça, como texto. */
export const appliedPricesSql = (alias = 'sale') =>
  `(SELECT json_object_agg(sp_applied.product_id, sp_applied.applied_price::text) FROM sale_products sp_applied WHERE sp_applied.sale_id = ${alias}.id AND sp_applied.applied_price IS NOT NULL) as "appliedPrices"`

/** Preço efetivo da peça na venda: o aplicado, senão o `salePrice` da peça. */
export function mapProducts(
  productIds: UUID[],
  productMap: Map<UUID, SaleReturnProductDto>,
  appliedPrices?: Record<string, string> | null
) {
  return productIds.map((pid) => {
    const product = productMap.get(pid)!
    return {
      productId: product.productId,
      productModelId: product.productModelId,
      productModelName: product.productModelName,
      // O driver devolve numeric como texto, embora o DTO declare number.
      salePrice: (appliedPrices?.[pid] ??
        product.salePrice) as typeof product.salePrice
    }
  })
}
