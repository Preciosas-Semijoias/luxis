import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type {
  CreateCartRuleDto,
  GetCartRulesPageParams,
  CartRuleDraftDto,
  CartRuleDto,
  CartRulePageDto,
  UpdateCartRuleDto
} from '@/api/model'
import {
  useCreateCartRule as useCreateCartRuleRaw,
  useDuplicateCartRule as useDuplicateCartRuleRaw,
  useEndCartRule as useEndCartRuleRaw,
  useGetCartRulesPage as useGetCartRulesPageRaw,
  useUpdateCartRule as useUpdateCartRuleRaw
} from '@/api/cart-rules/cart-rules'
import { ApiError } from '@/lib/api-client'
import { friendlyErrorMessage } from '@/lib/network-messages'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'

/** Uma página de regras de carrinho (filtros no banco). */
export function useCartRulesPage(
  params: GetCartRulesPageParams,
  enabled = true
) {
  const result = useGetCartRulesPageRaw(params, {
    query: {
      enabled,
      queryKey: queryKeys.cartRules.page(params),
      placeholderData: keepPreviousData,
      staleTime: 30 * 1000
    }
  })
  return { ...result, data: unwrapResponse<CartRulePageDto>(result.data) }
}

/** Mensagem do servidor (400 em pt-BR) ou a amigável do status. */
export function cartRuleErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    return friendlyErrorMessage(error.status, error.data)
  }
  return fallback
}

/**
 * Criar, editar, encerrar e duplicar. Criar/editar/encerrar renovam a lista;
 * os erros sobem para quem chamou (o formulário mostra a mensagem do servidor).
 */
export function useCartRuleActions() {
  const t = useTranslations('CartRules.toast')
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.cartRules.all() })

  const create = useCreateCartRuleRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('created'))
        await refresh()
      }
    }
  })
  const update = useUpdateCartRuleRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('updated'))
        await refresh()
      }
    }
  })
  const end = useEndCartRuleRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('ended'))
        await refresh()
      },
      onError: (error) => toast.error(cartRuleErrorMessage(error, t('error')))
    }
  })
  const duplicate = useDuplicateCartRuleRaw({
    mutation: {
      onError: (error) => toast.error(cartRuleErrorMessage(error, t('error')))
    }
  })

  return {
    create: (data: CreateCartRuleDto) =>
      create.mutateAsync({ data }).then((r) => r.data as CartRuleDto),
    update: (id: string, data: UpdateCartRuleDto) =>
      update.mutateAsync({ id, data }).then((r) => r.data as CartRuleDto),
    end: (id: string) => end.mutateAsync({ id }),
    /** Devolve o rascunho (não salvo) para abrir o formulário. */
    duplicate: (id: string) =>
      duplicate.mutateAsync({ id }).then((r) => r.data as CartRuleDraftDto),
    isEnding: end.isPending,
    isDuplicating: duplicate.isPending
  }
}
