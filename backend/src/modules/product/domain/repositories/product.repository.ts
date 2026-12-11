import { Product } from '@/modules/product/domain/entities/product.entity'
import { ProductStatus } from '@/modules/product/domain/enums/product-status.enum'
import { ProductPageQueryDto } from '@/modules/product/application/dtos/product-page-query.dto'
import {
  ProductCategorySummaryRowDto,
  ProductSummaryRowDto
} from '@/modules/product/application/dtos/product-summary.dto'
import { UUID } from 'crypto'

export type ProductPage = {
  items: Product[]
  total: number
  statusCounts: Record<string, number>
  totals: { unitCost: string; salePrice: string }
}

export abstract class ProductRepository {
  /**
   * Página de peças com busca, filtros e ordenação no banco. `scopeIds`
   * restringe o universo (revendedora: só as peças do estoque dela).
   */
  abstract findPage(
    query: ProductPageQueryDto,
    scopeIds?: UUID[]
  ): Promise<ProductPage>
  /** Contagem e somas por modelo e status, agregadas no banco. */
  /** Quem está com cada peça: o romaneio ou a transferência concluída mais recente. */
  abstract holders(
    ids: UUID[]
  ): Promise<{ productId: string; name: string; since: string }[]>
  abstract summarize(scopeIds?: UUID[]): Promise<ProductSummaryRowDto[]>
  abstract summarizeByCategory(
    scopeIds?: UUID[]
  ): Promise<ProductCategorySummaryRowDto[]>
  abstract findByStatus(status: ProductStatus): Promise<Product[]>
  abstract findById(id: UUID): Promise<Product | null>
  abstract findManyByIds(
    ids: UUID[],
    status?: ProductStatus[]
  ): Promise<Product[]>
  abstract findByBatchId(batchId: UUID): Promise<Product[]>
  abstract findByBatchIds(batchIds: UUID[]): Promise<Product[]>
  /**
   * Das peças dadas, as que nasceram de troca com o fornecedor (referenciadas
   * por `quality_occurrences.exchange_product_id`): não entram nos totais de
   * compra do lote.
   */
  abstract findExchangeBornIds(productIds: UUID[]): Promise<Set<UUID>>
  abstract create(product: Product): Promise<Product>
  abstract update(product: Product): Promise<Product>
  abstract updateStatus(id: UUID, status: ProductStatus): Promise<Product>
  abstract updateManyStatus(ids: UUID[], status: ProductStatus): Promise<void>
  abstract delete(id: UUID): Promise<void>
}
