import {
  useDeleteModelSupplierSpec as useDeleteRaw,
  useGetBatchItemSpecs as useGetBatchItemsRaw,
  useGetModelSupplierComparison as useComparisonRaw,
  useListModelSupplierSpecs as useListRaw,
  useOpenOutOfSpecOccurrences as useOpenRaw,
  useSetProductMeasuredWeight as useWeightRaw,
  useUpsertBatchItemSpec as useUpsertItemRaw,
  useUpsertModelSupplierSpec as useUpsertModelRaw
} from '@/api/specs/specs'
import type {
  BatchItemSpecDto,
  ModelSupplierComparisonDto,
  ModelSupplierSpecDto
} from '@/api/model'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'
import { invalidateQuality } from '@/hooks/use-quality'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

/**
 * Todas as consultas ficam desligadas (`enabled = false`) para quem não tem
 * acesso: a revendedora nunca chama estas rotas (o backend responderia 403).
 */
export function useModelSupplierSpecs(modelId: string, enabled = true) {
  const result = useListRaw(modelId, {
    query: {
      enabled: enabled && !!modelId,
      queryKey: [...queryKeys.specs.all(), 'model', modelId, 'suppliers'],
      staleTime: 30 * 1000
    }
  })
  return {
    ...result,
    data: unwrapResponse<ModelSupplierSpecDto[]>(result.data)
  }
}

export function useModelComparison(modelId: string, enabled = true) {
  const result = useComparisonRaw(modelId, {
    query: {
      enabled: enabled && !!modelId,
      queryKey: [...queryKeys.specs.all(), 'model', modelId, 'comparison'],
      staleTime: 30 * 1000
    }
  })
  return {
    ...result,
    data: unwrapResponse<ModelSupplierComparisonDto[]>(result.data)
  }
}

export function useBatchItemSpecs(batchId: string, enabled = true) {
  const result = useGetBatchItemsRaw(batchId, {
    query: {
      enabled: enabled && !!batchId,
      queryKey: [...queryKeys.specs.all(), 'batch', batchId, 'items'],
      staleTime: 10 * 1000
    }
  })
  return {
    ...result,
    data: unwrapResponse<BatchItemSpecDto[]>(result.data)
  }
}

/**
 * Toda mutação recarrega o que depende dela como `invalidateQuality` (combinado,
 * conferência, peças, estoque, lotes, modelos e catálogo, KPIs). O erro sai
 * como aviso; a tela decide o que fazer com o diálogo.
 */
function useFeedback(successKey: string, errorKey: string) {
  const t = useTranslations('HookFeedback.specs')
  const queryClient = useQueryClient()
  return {
    onSuccess: async () => {
      toast.success(t(successKey))
      await invalidateQuality(queryClient)
    },
    onError: (e: Error) => {
      toast.error(t(errorKey, { message: e.message || t('unexpectedError') }))
    }
  }
}

export function useUpsertModelSupplierSpec() {
  return useUpsertModelRaw({
    mutation: useFeedback('modelSaveSuccess', 'modelSaveError')
  })
}

export function useDeleteModelSupplierSpec() {
  return useDeleteRaw({
    mutation: useFeedback('modelDeleteSuccess', 'modelDeleteError')
  })
}

export function useUpsertBatchItemSpec() {
  return useUpsertItemRaw({
    mutation: useFeedback('itemSaveSuccess', 'itemSaveError')
  })
}

export function useSetProductMeasuredWeight() {
  return useWeightRaw({
    mutation: useFeedback('weightSuccess', 'weightError')
  })
}

export function useOpenOutOfSpecOccurrences() {
  const feedback = useFeedback('openSuccess', 'openError')
  const t = useTranslations('HookFeedback.specs')
  const queryClient = useQueryClient()
  return useOpenRaw({
    mutation: {
      ...feedback,
      onSuccess: async (response) => {
        const data = response?.data as
          | { opened?: unknown[]; failed?: unknown[] }
          | undefined
        const opened = data?.opened
        // Falha inesperada em alguma peça: o resultado é parcial, e o diálogo lista quais.
        if (Array.isArray(data?.failed) && data.failed.length > 0) {
          toast.warning(t('openPartial'))
          await invalidateQuality(queryClient)
          return
        }
        // Nenhuma peça abriu (todas ignoradas): aviso neutro, não o de sucesso.
        if (Array.isArray(opened) && opened.length === 0) {
          toast.warning(t('openNone'))
          await invalidateQuality(queryClient)
          return
        }
        await feedback.onSuccess()
      }
    }
  })
}
