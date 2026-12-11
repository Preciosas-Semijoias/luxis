import { Slug } from '@/modules/product-model/domain/value-objects/slug.vo'
import { ProductModelRepository } from '@/modules/product-model/domain/repositories/product-model.repository'
import { UUID } from 'crypto'

/**
 * Gera o slug de um nome consultando o repositório: se já existir, tenta
 * `-2`, `-3`... até achar um livre. `ignoreId` exclui o próprio modelo.
 */
export async function generateUniqueSlug(
  name: string,
  repository: Pick<ProductModelRepository, 'existsBySlug'>,
  ignoreId?: UUID
): Promise<Slug> {
  const base = Slug.fromText(name)
  let candidate = base
  let n = 2
  while (await repository.existsBySlug(candidate.getValue(), ignoreId)) {
    candidate = base.withSuffix(n)
    n++
  }
  return candidate
}
