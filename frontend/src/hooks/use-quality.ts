import {
  useAddOccurrencesToSupplierDispatch as useAddOccurrencesRaw,
  useCancelQualityOccurrence as useCancelOccurrenceRaw,
  useCancelSupplierDispatch as useCancelDispatchRaw,
  useCloseSupplierDispatch as useCloseDispatchRaw,
  useCreateSupplierDispatch as useCreateDispatchRaw,
  useDiscardQualityOccurrence as useDiscardOccurrenceRaw,
  useGetSupplierDispatch as useGetDispatchRaw,
  useGetSupplierQualitySummary as useGetSupplierQualityRaw,
  useListQualityOccurrences as useListOccurrencesRaw,
  useListSupplierDispatches as useListDispatchesRaw,
  useOpenQualityOccurrence as useOpenOccurrenceRaw,
  useRemoveOccurrenceFromSupplierDispatch as useRemoveOccurrenceRaw,
  useResolveSupplierDispatchItem as useResolveItemRaw,
  useSendSupplierDispatch as useSendDispatchRaw
} from '@/api/quality/quality'
import type {
  ListQualityOccurrencesParams,
  ListSupplierDispatchesParams,
  QualityOccurrenceDto,
  SupplierDispatchDetailDto,
  SupplierDispatchDto,
  SupplierQualityDto
} from '@/api/model'
import { getSupplierDispatch } from '@/api/quality/quality'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'
import { QueryClient, useQueries } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

/**
 * Todas as consultas ficam desligadas (`enabled = false`) para quem não tem
 * acesso: a revendedora nunca chama estas rotas (o backend responderia 403).
 */
export function useQualityOccurrences(
  params: ListQualityOccurrencesParams,
  enabled = true
) {
  const result = useListOccurrencesRaw(params, {
    query: {
      enabled,
      queryKey: [...queryKeys.quality.all(), 'occurrences', params],
      staleTime: 30 * 1000
    }
  })
  return {
    ...result,
    data: unwrapResponse<QualityOccurrenceDto[]>(result.data)
  }
}

export function useSupplierDispatches(
  params: ListSupplierDispatchesParams,
  enabled = true
) {
  const result = useListDispatchesRaw(params, {
    query: {
      enabled,
      queryKey: [...queryKeys.quality.all(), 'dispatches', params],
      staleTime: 30 * 1000
    }
  })
  return {
    ...result,
    data: unwrapResponse<SupplierDispatchDto[]>(result.data)
  }
}

export function useSupplierDispatch(id: string | null, enabled = true) {
  const result = useGetDispatchRaw(id ?? '', {
    query: {
      enabled: enabled && !!id,
      queryKey: [...queryKeys.quality.all(), 'dispatch', id],
      staleTime: 10 * 1000
    }
  })
  return {
    ...result,
    data: unwrapResponse<SupplierDispatchDetailDto>(result.data)
  }
}

/**
 * Ocorrências do fornecedor que já estão numa remessa não encerrada (montando ou
 * enviada): o servidor recusa incluí-las de novo, então a lista de peças as esconde.
 */
export function useBusyOccurrenceIds(supplierId: string, enabled = true) {
  const list = useSupplierDispatches({ supplierId }, enabled && !!supplierId)
  const active = (list.data ?? []).filter(
    (dispatch) => dispatch.status === 'OPEN' || dispatch.status === 'SENT'
  )
  const details = useQueries({
    queries: active.map((dispatch) => ({
      queryKey: [...queryKeys.quality.all(), 'dispatch', dispatch.id],
      queryFn: () => getSupplierDispatch(dispatch.id),
      staleTime: 10 * 1000
    }))
  })
  const ids = new Set<string>()
  for (const detail of details) {
    const data = unwrapResponse<SupplierDispatchDetailDto>(detail.data)
    for (const item of data?.items ?? []) ids.add(item.occurrence.id)
  }
  return {
    ids,
    isLoading: list.isLoading || details.some((detail) => detail.isLoading)
  }
}

export function useSupplierQuality(enabled = true) {
  const result = useGetSupplierQualityRaw({
    query: {
      enabled,
      queryKey: [...queryKeys.quality.all(), 'suppliers'],
      staleTime: 60 * 1000
    }
  })
  return {
    ...result,
    data: unwrapResponse<SupplierQualityDto[]>(result.data)
  }
}

/** Consultas de KPI (admin e Meu Espaço): chaves que começam com `kpi-`. */
const isKpiQuery = (query: { queryKey: readonly unknown[] }) =>
  typeof query.queryKey[0] === 'string' && query.queryKey[0].startsWith('kpi-')

/**
 * Reservar, devolver, enviar e conferir mexem no estoque: recarrega o que
 * depende dele (peças, inventário, lotes, modelos e preços, peças à venda e KPIs).
 * Combinado e conferência (`specs`) entram junto: a comparação conta ocorrências.
 */
export function invalidateQuality(queryClient: QueryClient) {
  return Promise.all([
    ...[
      queryKeys.quality.all(),
      queryKeys.specs.all(),
      queryKeys.products.all(),
      queryKeys.inventory.all(),
      queryKeys.batches.all(),
      queryKeys.productModels.all(),
      queryKeys.sales.availableProducts()
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    queryClient.invalidateQueries({ predicate: isKpiQuery })
  ])
}

function useFeedback(
  queryClient: QueryClient,
  successKey: string,
  errorKey: string
) {
  const t = useTranslations('HookFeedback.quality')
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

export function useOpenOccurrence(queryClient: QueryClient) {
  return useOpenOccurrenceRaw({
    mutation: useFeedback(queryClient, 'openSuccess', 'openError')
  })
}

export function useCancelOccurrence(queryClient: QueryClient) {
  return useCancelOccurrenceRaw({
    mutation: useFeedback(queryClient, 'cancelSuccess', 'cancelError')
  })
}

export function useDiscardOccurrence(queryClient: QueryClient) {
  return useDiscardOccurrenceRaw({
    mutation: useFeedback(queryClient, 'discardSuccess', 'discardError')
  })
}

export function useCreateDispatch(queryClient: QueryClient) {
  return useCreateDispatchRaw({
    mutation: useFeedback(
      queryClient,
      'createDispatchSuccess',
      'createDispatchError'
    )
  })
}

export function useAddOccurrences(queryClient: QueryClient) {
  return useAddOccurrencesRaw({
    mutation: useFeedback(queryClient, 'addSuccess', 'addError')
  })
}

export function useRemoveOccurrence(queryClient: QueryClient) {
  return useRemoveOccurrenceRaw({
    mutation: useFeedback(queryClient, 'removeSuccess', 'removeError')
  })
}

export function useSendDispatch(queryClient: QueryClient) {
  return useSendDispatchRaw({
    mutation: useFeedback(queryClient, 'sendSuccess', 'sendError')
  })
}

export function useCloseDispatch(queryClient: QueryClient) {
  return useCloseDispatchRaw({
    mutation: useFeedback(queryClient, 'closeSuccess', 'closeError')
  })
}

export function useCancelDispatch(queryClient: QueryClient) {
  return useCancelDispatchRaw({
    mutation: useFeedback(
      queryClient,
      'cancelDispatchSuccess',
      'cancelDispatchError'
    )
  })
}

export function useResolveItem(queryClient: QueryClient) {
  return useResolveItemRaw({
    mutation: useFeedback(queryClient, 'resolveSuccess', 'resolveError')
  })
}
