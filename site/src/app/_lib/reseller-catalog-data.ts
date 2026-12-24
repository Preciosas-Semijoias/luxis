import { unstable_rethrow } from 'next/navigation'
import {
  getPublicResellerCatalog,
  getPublicResellerCatalogItem,
  listPublicResellerCatalogCategories,
  listPublicResellerCatalogItems
} from '@/api'
import type { PublicCatalogCategoryDto } from '@/api/model'
import { isCatalogCode } from '@/lib/catalog-scope'
import type { CatalogItemResult, CatalogPageResult } from './catalog-data'
import { CATALOG_PAGE_SIZE, type CatalogParams } from './catalog-params'
import { serverFetchOptions } from './server-fetch'

// Código e slug vêm da URL (entrada pública): o que não tem o formato certo
// nem chega ao backend.
const MAX_SLUG_LENGTH = 200
const NOT_FOUND_STATUS = [400, 404, 414]

export type ResellerCatalogResult =
  | { state: 'found'; name: string }
  | { state: 'not-found' }
  | { state: 'error' }

// Nada do link fica em cache: desativar, trocar e a saída de uma peça do
// estoque valem na hora. Com `revalidate`, o Next serviria a resposta vencida
// enquanto revalida, sem limite de idade.
function linkFetchOptions(): RequestInit {
  const { next: _next, ...options } = serverFetchOptions() as RequestInit & {
    next?: unknown
  }
  return { ...options, cache: 'no-store' }
}

export async function getResellerCatalog(
  code: string
): Promise<ResellerCatalogResult> {
  if (!isCatalogCode(code)) return { state: 'not-found' }
  try {
    const res = await getPublicResellerCatalog(code, linkFetchOptions())
    const status: number = res.status
    if (status === 200 && 'resellerName' in (res.data ?? {})) {
      return {
        state: 'found',
        name: (res.data as { resellerName: string }).resellerName
      }
    }
    // Só o que diz que o link não existe; 429 e outros são passageiros.
    return { state: NOT_FOUND_STATUS.includes(status) ? 'not-found' : 'error' }
  } catch (error) {
    // `no-store` durante a geração estática lança um erro do próprio Next.
    unstable_rethrow(error)
    return { state: 'error' }
  }
}

export async function getResellerCatalogPage(
  code: string,
  params: CatalogParams
): Promise<CatalogPageResult> {
  if (!isCatalogCode(code)) return { ok: false }
  try {
    const res = await listPublicResellerCatalogItems(
      code,
      {
        ...(params.category && { category: params.category }),
        ...(params.q && { q: params.q }),
        ...(params.campanha && { campaign: params.campanha }),
        page: params.page,
        limit: CATALOG_PAGE_SIZE
      },
      linkFetchOptions()
    )
    if (res.status !== 200 || !Array.isArray(res.data?.items)) {
      return { ok: false }
    }
    return { ok: true, data: res.data }
  } catch (error) {
    unstable_rethrow(error)
    return { ok: false }
  }
}

export async function getResellerCategories(
  code: string
): Promise<PublicCatalogCategoryDto[]> {
  if (!isCatalogCode(code)) return []
  try {
    const res = await listPublicResellerCatalogCategories(
      code,
      linkFetchOptions()
    )
    if (res.status !== 200 || !Array.isArray(res.data)) return []
    return res.data
  } catch (error) {
    unstable_rethrow(error)
    return []
  }
}

export async function getResellerCatalogItem(
  code: string,
  slug: string
): Promise<CatalogItemResult> {
  if (!isCatalogCode(code) || !slug || slug.length > MAX_SLUG_LENGTH) {
    return { state: 'not-found' }
  }
  try {
    const res = await getPublicResellerCatalogItem(
      code,
      encodeURIComponent(slug),
      linkFetchOptions()
    )
    if (res.status === 200 && res.data?.slug) {
      return { state: 'found', item: res.data }
    }
    if (res.status === 404) return { state: 'not-found' }
    return { state: 'error' }
  } catch (error) {
    unstable_rethrow(error)
    return { state: 'error' }
  }
}
