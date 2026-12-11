import { useState } from 'react'
import {
  useSetProductModelFeatured,
  useSetProductModelPublication,
  useSetProductModelSortOrder
} from '@/api/product-models/product-models'
import type { ProductModel } from '@/lib/api-types'
import type { SortOrderChange } from '@/lib/catalog-preview'
import { catalogErrorMessage } from '@/hooks/use-product-model-catalog'
import { queryKeys } from '@/lib/query-keys'
import { useQueryClient } from '@tanstack/react-query'
import { useFormatter, useTranslations } from 'next-intl'
import { toast } from 'sonner'

type ModelsEnvelope = { data: ProductModel[]; status: number }

/**
 * Curadoria rápida do catálogo (ordem, destaque, publicar) com atualização
 * otimista: o preview muda na hora; se a API recusar, volta ao que era e avisa.
 * Usa os mesmos PATCH do diálogo de catálogo (use-product-model-catalog).
 */
export function useCatalogCuration() {
  const t = useTranslations('CatalogPage.toast')
  const format = useFormatter()
  const queryClient = useQueryClient()
  const sortOrder = useSetProductModelSortOrder()
  const featured = useSetProductModelFeatured()
  const publication = useSetProductModelPublication()
  const [pending, setPending] = useState(0)
  const key = queryKeys.productModels.all()

  /** Aplica `patches` no cache, roda a gravação e desfaz tudo se falhar. */
  async function run(
    patches: Map<string, Partial<ProductModel>>,
    write: () => Promise<unknown>,
    messages: { ok: string; error: string }
  ): Promise<boolean> {
    await queryClient.cancelQueries({ queryKey: key })
    const previous = queryClient.getQueryData<ModelsEnvelope>(key)
    queryClient.setQueryData<ModelsEnvelope>(key, (old) =>
      old && Array.isArray(old.data)
        ? {
            ...old,
            data: old.data.map((model) =>
              patches.has(model.id)
                ? { ...model, ...patches.get(model.id) }
                : model
            )
          }
        : old
    )
    setPending((n) => n + 1)
    try {
      await write()
      toast.success(messages.ok)
      return true
    } catch (error) {
      queryClient.setQueryData(key, previous)
      toast.error(catalogErrorMessage(error, messages.error))
      return false
    } finally {
      setPending((n) => n - 1)
      // Parte pode ter sido gravada mesmo com erro: confirma com o servidor.
      await queryClient.invalidateQueries({ queryKey: key })
    }
  }

  /** Grava a nova ordem (só o que mudou). */
  function reorder(changes: SortOrderChange[]) {
    if (changes.length === 0) return Promise.resolve(true)
    return run(
      new Map(changes.map((c) => [c.id, { sortOrder: c.sortOrder }])),
      () =>
        Promise.all(
          changes.map((c) =>
            sortOrder.mutateAsync({
              id: c.id,
              data: { sortOrder: c.sortOrder }
            })
          )
        ),
      { ok: t('orderSaved'), error: t('orderError') }
    )
  }

  function setFeatured(model: ProductModel, value: boolean) {
    const name = model.name.value
    return run(
      new Map([[model.id, { isFeatured: value }]]),
      () => featured.mutateAsync({ id: model.id, data: { featured: value } }),
      {
        ok: t(value ? 'featuredOn' : 'featuredOff', { name }),
        error: t('featuredError')
      }
    )
  }

  function publishNow(model: ProductModel) {
    return run(
      new Map([[model.id, { publishedAt: new Date().toISOString() }]]),
      () =>
        publication.mutateAsync({ id: model.id, data: { published: true } }),
      {
        ok: t('published', { name: model.name.value }),
        error: t('publishError')
      }
    )
  }

  /** Agenda a entrada no site para `at` (futuro); a peça fica "Agendado". */
  function schedule(model: ProductModel, at: Date) {
    return run(
      new Map([[model.id, { publishedAt: at.toISOString() }]]),
      () =>
        publication.mutateAsync({
          id: model.id,
          data: { published: true, publishAt: at.toISOString() }
        }),
      {
        ok: t('scheduled', {
          name: model.name.value,
          date: format.dateTime(at, { dateStyle: 'short', timeStyle: 'short' })
        }),
        error: t('scheduleError')
      }
    )
  }

  return {
    reorder,
    setFeatured,
    publishNow,
    schedule,
    isSaving: pending > 0
  }
}
