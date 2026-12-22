import { tagOf } from '@/lib/serial'
import type { GetAvailableCategoriesDto } from '@/lib/api-types'
import type { GetSaleProductDto } from '@/api/model'
import { isSellableStatus } from '@/lib/quality'
import { type PickerGroup, readPrice, readValue } from '@/components/form'

/**
 * Inclui as peças que já estão na venda (vendidas, logo fora da lista de
 * disponíveis) para que apareçam marcadas na edição.
 */
export function withSaleProducts(
  groups: PickerGroup[],
  products: GetSaleProductDto[] | undefined
): PickerGroup[] {
  if (!products?.length) return groups
  const next = groups.map((g) => ({ ...g, items: [...g.items] }))
  const known = new Set(next.flatMap((g) => g.items.map((i) => i.id)))
  for (const product of products) {
    if (known.has(product.id)) continue
    const groupId = product.modelId || product.modelName || 'sale'
    let group = next.find((g) => g.id === groupId)
    if (!group) {
      group = {
        id: groupId,
        title: product.modelName || tagOf(readValue(product.serialNumber)),
        subtitle: product.categoryName || undefined,
        items: []
      }
      next.push(group)
    }
    group.items.unshift({
      id: product.id,
      label: tagOf(readValue(product.serialNumber)),
      price: readPrice(product.salePrice)
    })
  }
  return next
}

/** Peças disponíveis para venda (categoria > modelo > peça) → grupos por modelo. */
export function categoriesToPickerGroups(
  categories: GetAvailableCategoriesDto
): PickerGroup[] {
  return categories.flatMap((category) =>
    category.models.map((model) => {
      const legacyId = (model as { modelId?: string }).modelId
      return {
        id: String(model.id ?? legacyId ?? model.modelName),
        title: model.modelName,
        subtitle: category.categoryName,
        imageUrl: model.imageUrl || undefined,
        items: model.products
          .filter((product) =>
            isSellableStatus((product as { status?: string }).status)
          )
          .map((product) => ({
            id: String(product.id),
            label: tagOf(readValue(product.serialNumber)),
            price: readPrice(product.salePrice)
          }))
      }
    })
  )
}
