import type { ProductModel } from '@/lib/api-types'
import { modelIdentityKey } from '@/lib/model-identity'

/** Item do lote ainda não enviado. */
export type BatchEntry = {
  modelId?: string
  modelName?: string
  /** Sigla do modelo novo; ausente = o servidor escolhe. */
  modelCode?: string
  categoryId?: string
  quantity: number
  unitCost: string
  salePrice: string
  photoUrl?: string
}

/** O que o painel do lote está editando. */
export type BatchModelTarget =
  | { mode: 'new'; name?: string }
  | { mode: 'existing'; model: ProductModel }
  /** `model` ausente: modelo criado neste lote, ainda não gravado. */
  | { mode: 'edit'; index: number; entry: BatchEntry; model?: ProductModel }

/**
 * Índice do item com o mesmo modelo (mesmo id, ou mesma categoria e mesmo
 * nome sem diferenciar caixa/acento, como o servidor compara); -1 se não há.
 */
export function findSameModel(
  entries: BatchEntry[],
  candidate: BatchEntry,
  ignoreIndex?: number
): number {
  return entries.findIndex((entry, index) => {
    if (index === ignoreIndex) return false
    if (entry.modelId && entry.modelId === candidate.modelId) return true
    return (
      !!entry.modelName &&
      !!candidate.modelName &&
      !!entry.categoryId &&
      entry.categoryId === candidate.categoryId &&
      modelIdentityKey(entry.modelName) ===
        modelIdentityKey(candidate.modelName)
    )
  })
}
