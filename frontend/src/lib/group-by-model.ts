export type ModelGroup<T> = { key: string; name: string | null; items: T[] }

/**
 * Junta peças do mesmo modelo, na ordem em que cada modelo aparece. Agrupa pelo
 * id (modelos homônimos não se misturam) ou, sem ele, pelo nome; peça sem
 * modelo fica sozinha.
 */
export function groupByModel<
  T extends { modelId?: string | null; modelName?: string | null }
>(items: T[]): ModelGroup<T>[] {
  const groups = new Map<string, ModelGroup<T>>()
  items.forEach((item, index) => {
    const key = item.modelId
      ? `id:${item.modelId}`
      : item.modelName
        ? `name:${item.modelName}`
        : `piece:${index}`
    const group = groups.get(key)
    if (group) group.items.push(item)
    else groups.set(key, { key, name: item.modelName ?? null, items: [item] })
  })
  return [...groups.values()]
}

/** O preço comum a todas as peças; `null` se variar. */
export function uniformPrice(items: { price: number }[]): number | null {
  const first = items[0]?.price
  return first !== undefined && items.every((i) => i.price === first)
    ? first
    : null
}

/** Preço cobrado na venda: o aplicado pelo pedido, senão o de venda da peça. */
export function chargedPrice(product: {
  appliedPrice?: string | null
  salePrice: string | number
}): number {
  return Number(product.appliedPrice ?? product.salePrice) || 0
}
