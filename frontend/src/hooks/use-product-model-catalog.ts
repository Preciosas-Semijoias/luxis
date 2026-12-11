import {
  useReplaceProductModelImages,
  useSetProductModelFeatured,
  useSetProductModelPublication,
  useSetProductModelSortOrder
} from '@/api/product-models/product-models'
import { ApiError } from '@/lib/api-client'
import { friendlyErrorMessage } from '@/lib/network-messages'
import { queryKeys } from '@/lib/query-keys'
import { useQueryClient } from '@tanstack/react-query'

export type CatalogChanges = {
  /** Galeria na ordem final; omitir = não mexe. */
  images?: { url: string; alt?: string }[]
  published?: boolean
  /** ISO futuro: agenda a publicação (só com `published: true`). */
  publishAt?: string
  featured?: boolean
  sortOrder?: number
}

/** Mensagem amigável de um erro da API (ex.: publicar sem foto, 400). */
export function catalogErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return friendlyErrorMessage(error.status, error.data)
  }
  return fallback
}

/**
 * Aplica as mudanças de catálogo de um modelo, em ordem: galeria primeiro
 * (publicar exige foto), depois publicação, destaque e ordem. Só admin.
 */
export function useSaveProductModelCatalog() {
  const queryClient = useQueryClient()
  const images = useReplaceProductModelImages()
  const publication = useSetProductModelPublication()
  const featured = useSetProductModelFeatured()
  const sortOrder = useSetProductModelSortOrder()

  async function save(id: string, changes: CatalogChanges) {
    try {
      if (changes.images !== undefined) {
        await images.mutateAsync({ id, data: { images: changes.images } })
      }
      if (changes.published !== undefined) {
        await publication.mutateAsync({
          id,
          data: {
            published: changes.published,
            ...(changes.publishAt ? { publishAt: changes.publishAt } : {})
          }
        })
      }
      if (changes.featured !== undefined) {
        await featured.mutateAsync({
          id,
          data: { featured: changes.featured }
        })
      }
      if (changes.sortOrder !== undefined) {
        await sortOrder.mutateAsync({
          id,
          data: { sortOrder: changes.sortOrder }
        })
      }
    } finally {
      // Mesmo com erro no meio, parte pode ter sido gravada: recarrega.
      await queryClient.invalidateQueries({
        queryKey: queryKeys.productModels.all()
      })
    }
  }

  return { save }
}
