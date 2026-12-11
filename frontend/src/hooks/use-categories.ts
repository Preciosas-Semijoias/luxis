import {
  useGetAllCategories as useGetAllCategoriesRaw,
  useCreateCategory as useCreateCategoryRaw
} from '@/api/categories/categories'
import type {
  Category,
  CreateCategoryDto as OrvalCreateCategoryDto
} from '@/api/model'
import type { WithFavorites } from '@/lib/favorites-indicator'
import { queryKeys } from '@/lib/query-keys'
import { unwrapResponse } from '@/lib/unwrap-response'
import { QueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

/** Categoria da listagem; `favorites` (soma dos modelos) só vem para o admin. */
export type CategoryListItem = Category & WithFavorites
export type GetAllCategoriesResponse = CategoryListItem[]
export type GetOneCategoryResponse = Category
export type CreateCategoryDto = OrvalCreateCategoryDto
export type CreateCategoryResponse = Category

export function useGetCategories() {
  const result = useGetAllCategoriesRaw({
    query: { queryKey: queryKeys.categories.all(), staleTime: 5 * 60 * 1000 }
  })
  return {
    ...result,
    data: unwrapResponse<CategoryListItem[]>(result.data)
  }
}

export function useCreateCategory(queryClient: QueryClient) {
  const t = useTranslations('HookFeedback.categories')

  const mutation = useCreateCategoryRaw({
    mutation: {
      onSuccess: async () => {
        toast.success(t('createSuccess'))
        await queryClient.invalidateQueries({
          queryKey: queryKeys.categories.all()
        })
      }
    }
  })

  return {
    ...mutation,
    mutate: (data: CreateCategoryDto) => mutation.mutate({ data }),
    mutateAsync: (data: CreateCategoryDto) => mutation.mutateAsync({ data })
  }
}
