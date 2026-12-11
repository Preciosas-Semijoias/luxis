import {
  keepPreviousData,
  type QueryClient,
  useQueryClient
} from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import {
  useGetOrderKpiSummary as useGetOrderKpiSummaryRaw,
  useGetOrdersByReseller as useGetOrdersByResellerRaw
} from '@/api/admins-kpis-orders/admins-kpis-orders'
import {
  useConfirmOrder as useConfirmOrderRaw,
  useGetOrder as useGetOrderRaw,
  usePreviewOrderConfirmation as usePreviewOrderConfirmationRaw,
  useSetOrderItemAvailability as useSetOrderItemAvailabilityRaw,
  useGetOrdersPage as useGetOrdersPageRaw,
  useGetMyOrders as useGetMyOrdersRaw,
  useUpdateOrderStatus as useUpdateOrderStatusRaw
} from '@/api/orders/orders'
import type {
  AdminOrderPageDto,
  GetOrderKpiSummaryParams,
  GetOrdersByResellerParams,
  GetOrdersPageParams,
  OrderConfirmationPreviewDto,
  OrderDetailDto,
  GetMyOrdersParams,
  OrderKpiSummaryDto,
  OrdersByResellerDto,
  ResellerOrderPageDto
} from '@/api/model'
import {
  customerEntersPortfolio,
  type OrderAction,
  patchItemAvailabilityInCache,
  patchOrderStatusInCache
} from '@/lib/orders'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'

/** Orders da revendedora logada (paginado, mais novos primeiro). */
export function useMyOrders(params: GetMyOrdersParams, enabled = true) {
  const result = useGetMyOrdersRaw(params, {
    query: {
      enabled,
      queryKey: queryKeys.orders.my(params),
      placeholderData: keepPreviousData,
      staleTime: 30 * 1000
    }
  })
  return { ...result, data: unwrapResponse<ResellerOrderPageDto>(result.data) }
}

/** Uma página de orders para a administração (filtros no banco). */
export function useOrdersPage(params: GetOrdersPageParams, enabled = true) {
  const result = useGetOrdersPageRaw(params, {
    query: {
      enabled,
      queryKey: queryKeys.orders.page(params),
      placeholderData: keepPreviousData,
      staleTime: 30 * 1000
    }
  })
  return { ...result, data: unwrapResponse<AdminOrderPageDto>(result.data) }
}

/** Detalhe de um pedido (itens, conferência e, nos faltantes, quem tem perto). */
export function useOrder(id: string | null | undefined, enabled = true) {
  const result = useGetOrderRaw(id ?? '', {
    query: {
      enabled: enabled && !!id,
      queryKey: queryKeys.orders.detail(id ?? ''),
      staleTime: 15 * 1000
    }
  })
  return { ...result, data: unwrapResponse<OrderDetailDto>(result.data) }
}

export function useOrderKpiSummary(params: GetOrderKpiSummaryParams) {
  const result = useGetOrderKpiSummaryRaw(params, {
    query: {
      queryKey: queryKeys.orders.kpiSummary(params),
      staleTime: 60 * 1000
    }
  })
  return { ...result, data: unwrapResponse<OrderKpiSummaryDto>(result.data) }
}

export function useOrdersByReseller(params: GetOrdersByResellerParams) {
  const result = useGetOrdersByResellerRaw(params, {
    query: {
      queryKey: queryKeys.orders.kpiByReseller(params),
      staleTime: 60 * 1000
    }
  })
  return {
    ...result,
    data: unwrapResponse<OrdersByResellerDto[]>(result.data)
  }
}

type Snapshot = [readonly unknown[], unknown][]

/**
 * Muda o status do order com atualização otimista: a lista já mostra o novo
 * status; se o servidor recusar, volta ao que estava (rollback). Ao contatar
 * ou vender, avisa que a cliente entrou na carteira.
 */
export function useUpdateOrderStatus(queryClient: QueryClient) {
  const t = useTranslations('Orders.toast')
  const ordersKey = queryKeys.orders.all()

  const mutation = useUpdateOrderStatusRaw<
    Error & { status?: number },
    { snapshot: Snapshot }
  >({
    mutation: {
      onMutate: async ({ id, data }) => {
        await queryClient.cancelQueries({ queryKey: ordersKey })
        const snapshot = queryClient.getQueriesData({
          queryKey: ordersKey
        }) as Snapshot
        queryClient.setQueriesData({ queryKey: ordersKey }, (old) =>
          patchOrderStatusInCache(old, id, data.status)
        )
        return { snapshot }
      },
      onError: (error, _vars, context) => {
        for (const [key, value] of context?.snapshot ?? []) {
          queryClient.setQueryData(key, value)
        }
        toast.error(error.status === 409 ? t('conflict') : t('error'))
      },
      onSuccess: (_response, { data }) => {
        // A carteira ganhou a cliente: as listas de clientes precisam recarregar.
        if (customerEntersPortfolio(data.status)) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.customers.all()
          })
        }
      },
      onSettled: () => queryClient.invalidateQueries({ queryKey: ordersKey })
    }
  })

  return {
    ...mutation,
    /**
     * `portfolio` diz se o aviso "cliente entrou na carteira" cabe (por padrão
     * sim ao contatar/vender; a administração passa `false` para order sem
     * revendedora).
     */
    mutate: (
      id: string,
      status: OrderAction,
      options?: { portfolio?: boolean }
    ) =>
      mutation.mutate(
        { id, data: { status } },
        {
          onSuccess: () => {
            const portfolio =
              options?.portfolio ?? customerEntersPortfolio(status)
            toast.success(
              portfolio && customerEntersPortfolio(status)
                ? t('portfolio')
                : t('updated')
            )
          }
        }
      )
  }
}

/**
 * Marca o item como "Tenho", "Não tenho" ou volta a "Não conferido" com
 * atualização otimista no detalhe; se o servidor recusar, volta ao que estava
 * e avisa. Ao fim, recarrega o detalhe e as listas de pedidos.
 */
export function useSetOrderItemAvailability() {
  const t = useTranslations('OrderDetail')
  const queryClient = useQueryClient()

  return useSetOrderItemAvailabilityRaw<
    Error & { status?: number },
    { snapshot: Snapshot }
  >({
    mutation: {
      onMutate: async ({ id, itemId, data }) => {
        const key = queryKeys.orders.detail(id)
        await queryClient.cancelQueries({ queryKey: key })
        const snapshot = queryClient.getQueriesData({
          queryKey: key
        }) as Snapshot
        queryClient.setQueriesData({ queryKey: key }, (old) =>
          patchItemAvailabilityInCache(old, itemId, data.availability)
        )
        return { snapshot }
      },
      onError: (_error, _vars, context) => {
        for (const [key, value] of context?.snapshot ?? []) {
          queryClient.setQueryData(key, value)
        }
        toast.error(t('availabilityError'))
      },
      onSuccess: (response, { id }) => {
        // A resposta traz o pedido já com a proximidade calculada.
        queryClient.setQueryData(queryKeys.orders.detail(id), response)
      },
      onSettled: () =>
        queryClient.invalidateQueries({ queryKey: queryKeys.orders.all() })
    }
  })
}

/** Confere preço do pedido x preço atual, linha a linha (só enquanto o diálogo está aberto). */
export function useOrderConfirmationPreview(
  id: string | null | undefined,
  enabled = true
) {
  const result = usePreviewOrderConfirmationRaw(id ?? '', {
    query: {
      enabled: enabled && !!id,
      queryKey: queryKeys.orders.confirmationPreview(id ?? ''),
      staleTime: 0
    }
  })
  return {
    ...result,
    data: unwrapResponse<OrderConfirmationPreviewDto>(result.data)
  }
}

/**
 * Confirma o pedido e cria a venda. Ao fim recarrega pedidos, vendas, estoque
 * e peças (a venda mexe em todos). Erro 409 (já confirmado, peça indisponível,
 * preço mudou) também recarrega, e a mensagem do servidor fica com quem chamou.
 */
export function useConfirmOrder() {
  const t = useTranslations('ConfirmOrder')
  const queryClient = useQueryClient()
  const refreshOrders = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.orders.all() })

  return useConfirmOrderRaw<Error & { status?: number }>({
    mutation: {
      onSuccess: async () => {
        toast.success(t('toast.success'))
        await Promise.all([
          refreshOrders(),
          queryClient.invalidateQueries({ queryKey: queryKeys.sales.all() }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.inventory.all()
          }),
          queryClient.invalidateQueries({ queryKey: queryKeys.products.all() }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.sales.availableProducts()
          })
        ])
      },
      onError: async (error) => {
        if (error.status === 409) {
          await Promise.all([
            refreshOrders(),
            queryClient.invalidateQueries({
              queryKey: queryKeys.sales.availableProducts()
            })
          ])
        }
      }
    }
  })
}
