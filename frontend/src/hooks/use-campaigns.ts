import { keepPreviousData, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type {
  CampaignDraftDto,
  CampaignDto,
  CampaignPageDto,
  CampaignWindowPreviewDto,
  CreateCampaignDto,
  GetCampaignPageParams,
  PaletteDto,
  UpdateCampaignDto
} from '@/api/model'
import {
  useArchiveCampaign as useArchiveCampaignRaw,
  useCreateCampaign as useCreateCampaignRaw,
  useDuplicateCampaign as useDuplicateCampaignRaw,
  useGetCampaignPage as useGetCampaignPageRaw,
  useListCampaignPalettes as useListCampaignPalettesRaw,
  usePreviewCampaignWindow as usePreviewCampaignWindowRaw,
  useUpdateCampaign as useUpdateCampaignRaw
} from '@/api/campaigns/campaigns'
import { ApiError } from '@/lib/api-client'
import { friendlyErrorMessage } from '@/lib/network-messages'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'

/** Uma página de campanhas (filtros no banco). */
export function useCampaignsPage(
  params: GetCampaignPageParams,
  enabled = true
) {
  const result = useGetCampaignPageRaw(params, {
    query: {
      enabled,
      queryKey: queryKeys.campaigns.page(params),
      placeholderData: keepPreviousData,
      staleTime: 30 * 1000
    }
  })
  return { ...result, data: unwrapResponse<CampaignPageDto>(result.data) }
}

/** Catálogo fechado de paletas (o servidor é a fonte). */
export function useCampaignPalettes() {
  const result = useListCampaignPalettesRaw({
    query: { queryKey: queryKeys.campaigns.palettes(), staleTime: 5 * 60_000 }
  })
  return { ...result, data: unwrapResponse<PaletteDto[]>(result.data) }
}

/** Mensagem do servidor (400/409 em pt-BR) ou a amigável do status. */
export function campaignErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    return friendlyErrorMessage(error.status, error.data)
  }
  return fallback
}

/**
 * Criar, editar, duplicar e arquivar. Criar/editar/arquivar renovam a lista;
 * os erros de criar/editar sobem para o formulário mostrar a mensagem do servidor.
 */
export function useCampaignActions() {
  const t = useTranslations('Campaigns.toast')
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.campaigns.all() })

  const create = useCreateCampaignRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('created'))
        await refresh()
      }
    }
  })
  const update = useUpdateCampaignRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('updated'))
        await refresh()
      }
    }
  })
  const archive = useArchiveCampaignRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('archived'))
        await refresh()
      },
      onError: (error) => toast.error(campaignErrorMessage(error, t('error')))
    }
  })
  const duplicate = useDuplicateCampaignRaw({
    mutation: {
      onError: (error) => toast.error(campaignErrorMessage(error, t('error')))
    }
  })

  return {
    create: (data: CreateCampaignDto) =>
      create.mutateAsync({ data }).then((r) => r.data as CampaignDto),
    update: (id: string, data: UpdateCampaignDto) =>
      update.mutateAsync({ id, data }).then((r) => r.data as CampaignDto),
    archive: (id: string) => archive.mutateAsync({ id }),
    /** Devolve o rascunho (não salvo) para abrir o formulário. */
    duplicate: (id: string) =>
      duplicate.mutateAsync({ id }).then((r) => r.data as CampaignDraftDto),
    isArchiving: archive.isPending,
    isDuplicating: duplicate.isPending
  }
}

/** Efeito de uma nova janela nas ofertas ligadas (só leitura, nada é gravado). */
export function useCampaignWindowPreview() {
  const preview = usePreviewCampaignWindowRaw()
  return {
    preview: (id: string, window: { startsAt: string; endsAt: string }) =>
      preview
        .mutateAsync({ id, data: window })
        .then((r) => r.data as CampaignWindowPreviewDto),
    isPending: preview.isPending
  }
}
