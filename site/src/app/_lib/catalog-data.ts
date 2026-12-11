import {
  getPublicCatalogItem,
  listPublicCatalog,
  listPublicCategories
} from '@/api'
import type {
  PublicCatalogCategoryDto,
  PublicCatalogItemDto,
  PublicCatalogPageDto
} from '@/api/model'
import { CATALOG_PAGE_SIZE, type CatalogParams } from './catalog-params'

// Mesmo criterio do site-data: cache de 60 s (ISR) e espera maxima de 5 s, para
// o backend fora do ar nao quebrar nem travar a pagina ou o build.
const FETCH_OPTIONS = () =>
  ({
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(5000)
  }) as RequestInit

const MAX_SLUG_LENGTH = 200
const SITEMAP_PAGE_SIZE = 48
const SITEMAP_MAX_PAGES = 200

export type CatalogPageResult =
  | { ok: true; data: PublicCatalogPageDto }
  | { ok: false }

// Uma pagina do catalogo; `ok: false` quando o backend falha (a pagina mostra o estado de erro).
export async function getCatalogPage(
  params: CatalogParams
): Promise<CatalogPageResult> {
  try {
    const res = await listPublicCatalog(
      {
        ...(params.category && { category: params.category }),
        ...(params.q && { q: params.q }),
        ...(params.campanha && { campaign: params.campanha }),
        page: params.page,
        limit: CATALOG_PAGE_SIZE
      },
      FETCH_OPTIONS()
    )
    if (res.status !== 200 || !Array.isArray(res.data?.items)) {
      return { ok: false }
    }
    return { ok: true, data: res.data }
  } catch {
    return { ok: false }
  }
}

// Categorias com peca publicada; vazio em falha (a listagem funciona sem os chips).
export async function getCategories(): Promise<PublicCatalogCategoryDto[]> {
  try {
    const res = await listPublicCategories(FETCH_OPTIONS())
    if (res.status !== 200 || !Array.isArray(res.data)) return []
    return res.data
  } catch {
    return []
  }
}

export type CatalogItemResult =
  | { state: 'found'; item: PublicCatalogItemDto }
  | { state: 'not-found' }
  | { state: 'error' }

// Peca por slug. O slug vem da URL (entrada publica): vazio/gigante nem chega
// ao backend e o resto e codificado para nao alterar o caminho da requisicao.
export async function getCatalogItem(slug: string): Promise<CatalogItemResult> {
  if (!slug || slug.length > MAX_SLUG_LENGTH) return { state: 'not-found' }
  try {
    const res = await getPublicCatalogItem(
      encodeURIComponent(slug),
      FETCH_OPTIONS()
    )
    if (res.status === 200 && res.data?.slug) {
      return { state: 'found', item: res.data }
    }
    if (res.status === 404) return { state: 'not-found' }
    return { state: 'error' }
  } catch {
    return { state: 'error' }
  }
}

// Todos os slugs publicados (sitemap), paginando o backend. Qualquer falha
// devolve [] para o sitemap sair so com as paginas estaticas.
export async function listAllCatalogSlugs(): Promise<string[]> {
  const slugs: string[] = []
  try {
    for (let page = 1; page <= SITEMAP_MAX_PAGES; page++) {
      const res = await listPublicCatalog(
        { page, limit: SITEMAP_PAGE_SIZE },
        FETCH_OPTIONS()
      )
      if (res.status !== 200 || !Array.isArray(res.data?.items)) return []
      slugs.push(...res.data.items.map((i) => i.slug))
      if (res.data.items.length === 0 || slugs.length >= res.data.total) break
    }
    return slugs
  } catch {
    return []
  }
}
