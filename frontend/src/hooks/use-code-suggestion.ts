import { useEffect, useState } from 'react'
import { useSuggestCategoryCode } from '@/api/categories/categories'
import { useSuggestProductModelCode } from '@/api/product-models/product-models'
import type {
  CodeSuggestionDto,
  SuggestProductModelCodeParams
} from '@/api/model'
import { unwrapResponse } from '@/lib/unwrap-response'

const DELAY_MS = 300

/** `settled` é falso enquanto a pessoa digita: a sugestão ainda é do texto anterior. */
function useSettled<T>(value: T): { value: T; settled: boolean } {
  const key = JSON.stringify(value)
  const [current, setCurrent] = useState({ key, value })
  useEffect(() => {
    const timer = setTimeout(
      () => setCurrent({ key, value: JSON.parse(key) as T }),
      DELAY_MS
    )
    return () => clearTimeout(timer)
  }, [key])
  return { value: current.value, settled: current.key === key }
}

/** Sigla livre para o nome da categoria; vazio enquanto não há uma pronta. */
export function useCategoryCodeSuggestion(name: string): string | undefined {
  const { value, settled } = useSettled({ name: name.trim() })
  const { data } = useSuggestCategoryCode(value, {
    query: { enabled: value.name.length > 1, retry: false }
  })
  return settled ? unwrapResponse<CodeSuggestionDto>(data)?.code : undefined
}

/** Sigla livre para o modelo dentro da categoria. */
export function useModelCodeSuggestion(
  params: SuggestProductModelCodeParams
): string | undefined {
  const { value, settled } = useSettled({ ...params, name: params.name.trim() })
  const { data } = useSuggestProductModelCode(value, {
    query: {
      enabled:
        value.name.length > 1 && !!(value.categoryId || value.categoryName),
      retry: false
    }
  })
  return settled ? unwrapResponse<CodeSuggestionDto>(data)?.code : undefined
}
