import type { QueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { OrdersOptInResponseDto, User } from '@/api/model'
import {
  useGetOneUser as useGetOneUserRaw,
  useUpdateMyOrdersOptIn as useUpdateMyOrdersOptInRaw
} from '@/api/users/users'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'

/** Chave da própria revendedora (traz lat/lng/opt-in; o backend só mostra ao dono e ao admin). */
const meKey = (userId: string) =>
  [...queryKeys.users.all(), 'me-orders', userId] as const

/**
 * Estado do "receber contatos de clientes do site" da própria revendedora.
 * `hasLocation` vem das coordenadas da residência: o endereço em si nunca é
 * mostrado aqui.
 */
export function useMyOrdersOptIn(userId: string | undefined, enabled = true) {
  const result = useGetOneUserRaw(userId ?? '', {
    query: {
      queryKey: meKey(userId ?? ''),
      enabled: enabled && !!userId,
      staleTime: 60 * 1000
    }
  })
  const user = unwrapResponse<User>(result.data)
  return {
    isLoading: result.isLoading,
    isError: result.isError,
    ordersOptIn: user?.ordersOptIn ?? false,
    hasLocation: typeof user?.lat === 'number' && typeof user?.lng === 'number'
  }
}

export function useUpdateMyOrdersOptIn(
  queryClient: QueryClient,
  userId: string | undefined
) {
  const t = useTranslations('OrdersOptIn')

  const mutation = useUpdateMyOrdersOptInRaw({
    mutation: {
      onSuccess: async (response) => {
        const body = unwrapResponse<OrdersOptInResponseDto>(response)
        toast.success(t(body?.ordersOptIn ? 'enabledToast' : 'disabledToast'))
        await queryClient.invalidateQueries({
          queryKey: meKey(userId ?? '')
        })
      },
      onError: () => {
        toast.error(t('saveError'))
      }
    }
  })

  return {
    ...mutation,
    mutate: (enabled: boolean) => mutation.mutate({ data: { enabled } })
  }
}
