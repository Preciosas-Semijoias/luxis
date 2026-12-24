import {
  useGetBatchesPage as useGetBatchesPageRaw,
  useGetBatchesSummary as useGetBatchesSummaryRaw,
  useCreateBatch as useCreateBatchRaw,
  useDeleteBatch as useDeleteBatchRaw
} from '@/api/batches/batches'
import type {
  BatchPageResponseDto,
  BatchSummaryDto,
  GetBatchesPageParams,
  GetBatchDto,
  CreateBatchDto as OrvalCreateBatchDto
} from '@/api/model'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'
import { keepPreviousData, QueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

export type GetOneBatchResponse = GetBatchDto
/** Lote sem as peças (totais já somados no banco). */
export type BatchSummary = BatchSummaryDto
export type CreateBatchDto = OrvalCreateBatchDto

/** Uma página de lotes (busca, filtros e ordenação no banco). */
export function useBatchesPage(params: GetBatchesPageParams, enabled = true) {
  const result = useGetBatchesPageRaw(params, {
    query: {
      enabled,
      // Sob a chave do recurso: toda invalidação recarrega as páginas.
      queryKey: [...queryKeys.batches.all(), 'page', params],
      placeholderData: keepPreviousData,
      staleTime: 30 * 1000
    }
  })
  return { ...result, data: unwrapResponse<BatchPageResponseDto>(result.data) }
}

/**
 * Todos os lotes sem as peças: o bastante para totais, KPIs, nomes e datas.
 * Sob a chave de lotes, toda invalidação também o recarrega.
 */
export function useBatchesSummary(enabled = true) {
  const result = useGetBatchesSummaryRaw({
    query: {
      enabled,
      queryKey: [...queryKeys.batches.all(), 'summary'],
      staleTime: 5 * 60 * 1000
    }
  })
  return {
    ...result,
    data: unwrapResponse<BatchSummaryDto[]>(result.data)
  }
}

export function useCreateBatch(queryClient: QueryClient) {
  const t = useTranslations('HookFeedback.batches')

  const mutation = useCreateBatchRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('createSuccess'))
        await queryClient.invalidateQueries({
          queryKey: queryKeys.batches.all()
        })
      },
      onError: (e: Error) => {
        toast.error(e.message || t('createError'))
      }
    }
  })

  return {
    ...mutation,
    mutate: (data: CreateBatchDto) => mutation.mutate({ data }),
    mutateAsync: (data: CreateBatchDto) => mutation.mutateAsync({ data })
  }
}

export function useDeleteBatch(queryClient: QueryClient) {
  const t = useTranslations('HookFeedback.batches')

  const mutation = useDeleteBatchRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('deleteSuccess'))
        await queryClient.invalidateQueries({
          queryKey: queryKeys.batches.all()
        })
      },
      onError: (e: Error) => {
        toast.error(e.message || t('deleteError'))
      }
    }
  })

  return {
    ...mutation,
    mutate: (id: string) => mutation.mutate({ id }),
    mutateAsync: (id: string) => mutation.mutateAsync({ id })
  }
}
