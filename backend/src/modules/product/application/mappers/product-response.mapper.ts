import { ProductResponseDto } from '@/modules/product/application/dtos/product-response.dto'
import { Product } from '@/modules/product/domain/entities/product.entity'

export class ProductResponseMapper {
  /**
   * `measuredWeightG` (peso próprio da peça) só entra quando o chamador de staff
   * o buscou à parte (`ProductMeasuredWeightReader`); o Product de domínio nunca o carrega.
   */
  static toDto(
    product: Product,
    measuredWeightG?: string | null
  ): ProductResponseDto {
    return {
      id: product.id,
      serialNumber: product.serialNumber.getValue(),
      modelId: product.modelId,
      batchId: product.batchId,
      unitCost: product.unitCost.getValue(),
      salePrice: product.salePrice.getValue(),
      status: product.status,
      ...(measuredWeightG !== undefined ? { measuredWeightG } : {})
    }
  }

  static toDtoList(
    products: Product[],
    measuredWeights?: Map<string, string | null>
  ): ProductResponseDto[] {
    return products.map((product) =>
      ProductResponseMapper.toDto(
        product,
        measuredWeights ? (measuredWeights.get(product.id) ?? null) : undefined
      )
    )
  }
}
