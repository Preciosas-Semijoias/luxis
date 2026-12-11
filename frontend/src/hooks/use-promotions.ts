import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type {
  CreatePromotionDto,
  GetPromotionsPageParams,
  PromotionDraftDto,
  PromotionDto,
  PromotionPageDto,
  UpdatePromotionDto
} from '@/api/model'
import {
  useCreatePromotion as useCreatePromotionRaw,
  useDuplicatePromotion as useDuplicatePromotionRaw,
  useEndPromotion as useEndPromotionRaw,
  useGetPromotionsPage as useGetPromotionsPageRaw,
  useUpdatePromotion as useUpdatePromotionRaw
} from '@/api/promotions/promotions'
import { ApiError } from '@/lib/api-client'
import { friendlyErrorMessage } from '@/lib/network-messages'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'

/** Uma página de promoções (filtros no banco). */
export function usePromotionsPage(
  params: GetPromotionsPageParams,
  enabled = true
) {
  const result = useGetPromotionsPageRaw(params, {
    query: {
      enabled,
      queryKey: queryKeys.promotions.page(params),
      placeholderData: keepPreviousData,
      staleTime: 30 * 1000
    }
  })
  return { ...result, data: unwrapResponse<PromotionPageDto>(result.data) }
}

/** Mensagem do servidor (400 em pt-BR) ou a amigável do status. */
export function promotionErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    return friendlyErrorMessage(error.status, error.data)
  }
  return fallback
}

/**
 * Criar, editar, encerrar e duplicar. Criar/editar/encerrar renovam a lista;
 * os erros sobem para quem chamou (o formulário mostra a mensagem do servidor).
 */
export function usePromotionActions() {
  const t = useTranslations('Promotions.toast')
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.promotions.all() })

  const create = useCreatePromotionRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('created'))
        await refresh()
      }
    }
  })
  const update = useUpdatePromotionRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('updated'))
        await refresh()
      }
    }
  })
  const end = useEndPromotionRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('ended'))
        await refresh()
      },
      onError: (error) => toast.error(promotionErrorMessage(error, t('error')))
    }
  })
  const duplicate = useDuplicatePromotionRaw({
    mutation: {
      onError: (error) => toast.error(promotionErrorMessage(error, t('error')))
    }
  })

  return {
    create: (data: CreatePromotionDto) =>
      create.mutateAsync({ data }).then((r) => r.data as PromotionDto),
    update: (id: string, data: UpdatePromotionDto) =>
      update.mutateAsync({ id, data }).then((r) => r.data as PromotionDto),
    end: (id: string) => end.mutateAsync({ id }),
    /** Devolve o rascunho (não salvo) para abrir o formulário. */
    duplicate: (id: string) =>
      duplicate.mutateAsync({ id }).then((r) => r.data as PromotionDraftDto),
    isEnding: end.isPending,
    isDuplicating: duplicate.isPending
  }
}
