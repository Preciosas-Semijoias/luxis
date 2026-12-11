import {
  useGetSiteSettings as useGetSiteSettingsRaw,
  useUpdateSiteSettings as useUpdateSiteSettingsRaw
} from '@/api/site-settings/site-settings'
import type {
  SiteSettings,
  UpdateSiteSettingsDto as OrvalUpdateSiteSettingsDto
} from '@/api/model'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'
import type { QueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

export type UpdateSiteSettingsDto = OrvalUpdateSiteSettingsDto

/** Configurações do site (só ADMIN; os outros papéis recebem 403). */
export function useSiteSettings(enabled = true) {
  const result = useGetSiteSettingsRaw({
    query: {
      queryKey: queryKeys.siteSettings.all(),
      staleTime: 5 * 60 * 1000,
      enabled
    }
  })
  return {
    ...result,
    data: unwrapResponse<SiteSettings>(result.data)
  }
}

export function useUpdateSiteSettings(queryClient: QueryClient) {
  const t = useTranslations('SiteSettings')

  const mutation = useUpdateSiteSettingsRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('saved'))
        await queryClient.invalidateQueries({
          queryKey: queryKeys.siteSettings.all()
        })
      },
      onError: (e: Error) => {
        toast.error(
          t('saveError', { message: e.message || t('unexpectedError') })
        )
      }
    }
  })

  return {
    ...mutation,
    mutateAsync: (dto: UpdateSiteSettingsDto) =>
      mutation.mutateAsync({ data: dto })
  }
}
