import {
  useGetAllProductModels as useGetAllProductModelsRaw,
  useGetProductModelPrices as useGetProductModelPricesRaw,
  useUpdateProductModel as useUpdateProductModelRaw,
  useDeleteProductModel as useDeleteProductModelRaw
} from '@/api/product-models/product-models'
import type {
  ModelPricesDto,
  ProductModel,
  UpdateProductModelDto as OrvalUpdateModelDto
} from '@/api/model'
import type { WithFavorites } from '@/lib/favorites-indicator'
import { ApiError } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'
import { QueryClient, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

export type UpdateModelDto = OrvalUpdateModelDto

/** Modelo da listagem; `favorites` só vem para o admin. */
export type ModelListItem = ProductModel & WithFavorites

export function useGetModels() {
  const result = useGetAllProductModelsRaw({
    query: { queryKey: queryKeys.productModels.all(), staleTime: 5 * 60 * 1000 }
  })
  return {
    ...result,
    data: unwrapResponse<ModelListItem[]>(result.data)
  }
}

/**
 * Faixa e detalhe de preços por modelo (derivados das peças). Só admin e assistente
 * recebem; `enabled=false` (revendedora) nem chama a API.
 */
export function useModelPrices(enabled: boolean) {
  const result = useGetProductModelPricesRaw({
    query: {
      queryKey: queryKeys.productModels.prices(),
      staleTime: 60 * 1000,
      enabled
    }
  })
  return {
    ...result,
    data: unwrapResponse<ModelPricesDto[]>(result.data)
  }
}

export function useChangeProductModel(qClient: QueryClient) {
  const t = useTranslations('HookFeedback.productModels')

  const mutation = useUpdateProductModelRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('updateSuccess'))
        await qClient.invalidateQueries({
          queryKey: queryKeys.productModels.all()
        })
      },
      onError: (error: unknown) => {
        toast.error(t('updateError'), {
          description: error instanceof ApiError ? error.message : undefined
        })
      }
    }
  })

  return {
    ...mutation,
    mutate: ({ id, dto }: { id: string; dto: UpdateModelDto }) =>
      mutation.mutate({ id, data: dto }),
    mutateAsync: ({ id, dto }: { id: string; dto: UpdateModelDto }) =>
      mutation.mutateAsync({ id, data: dto })
  }
}

export function useDeleteProductModel(qClient?: QueryClient) {
  const t = useTranslations('HookFeedback.productModels')
  const queryClient = useQueryClient()

  const mutation = useDeleteProductModelRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('deleteSuccess'))
        const active = qClient ?? queryClient
        await active.invalidateQueries({
          queryKey: queryKeys.productModels.all()
        })
      },
      onError: (error: unknown) => {
        toast.error(t('deleteError'), {
          description: error instanceof ApiError ? error.message : undefined
        })
      }
    }
  })

  return {
    ...mutation,
    mutate: (id: string) => mutation.mutate({ id }),
    mutateAsync: (id: string) => mutation.mutateAsync({ id })
  }
}
