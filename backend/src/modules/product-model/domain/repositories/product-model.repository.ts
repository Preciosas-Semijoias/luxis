import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { UUID } from 'crypto'

export abstract class ProductModelRepository {
  abstract findAll(): Promise<ProductModel[]>
  abstract findById(id: UUID): Promise<ProductModel | null>
  abstract create(model: ProductModel): Promise<ProductModel>
  abstract update(model: ProductModel): Promise<ProductModel>
  abstract delete(id: UUID): Promise<void>
  /** Sigla livre na categoria (e fora de `taken`), parecida com o nome. */
  abstract suggestCode(input: {
    name: string
    categoryId?: UUID
    categoryName?: string
    taken?: string[]
  }): Promise<string>
  /** Há combinado por fornecedor ou conferência de lote para o modelo (FKs RESTRICT impedem apagá-lo). */
  abstract hasSpecs(id: UUID): Promise<boolean>
  /** Slug já usado por outro modelo (`ignoreId` exclui o próprio). */
  abstract existsBySlug(slug: string, ignoreId?: UUID): Promise<boolean>
  /** Alguma galeria ou foto principal (de qualquer modelo) usa esta URL. */
  abstract isImageUrlReferenced(url: string): Promise<boolean>
  abstract findManyByIds(ids: UUID[]): Promise<ProductModel[]>
  /** Modelo de mesmo nome (sem caixa, acento e espaços extras) e categoria. */
  abstract findByIdentity(
    name: string,
    categoryId: UUID
  ): Promise<ProductModel | null>
  /**
   * Devolve o modelo existente de mesmo nome e categoria; só cria se não houver.
   * Seguro contra chamadas simultâneas (nunca gera duplicata).
   */
  abstract findOrCreate(model: ProductModel): Promise<ProductModel>
}
