import type { PublicCatalogPromotionDto } from '@/api/model'
import type { Category, ProductModel } from '@/lib/api-types'
import type { WithFavorites } from '@/lib/favorites-indicator'
import type { ProductSummaryRow } from '@/lib/kpi/metrics'

/**
 * Reprodução, no admin, das regras que o site público aplica ao catálogo
 * (backend/src/modules/catalog/infrastructure/catalog.typeorm-query.repository.ts
 * e site/src/app). Função pura: o preview mostra o que o público veria.
 */

/** Quantas peças em destaque cabem na faixa da home (site: getFeaturedItems(4)). */
export const HOME_FEATURED_LIMIT = 4
/** Peças por página em /catalogo (site: CATALOG_PAGE_SIZE). */
export const CATALOG_PAGE_SIZE = 12
/** Tamanho máximo do texto de busca (site: MAX_QUERY_LENGTH). */
export const MAX_QUERY_LENGTH = 80

/** Motivos pelos quais uma peça não aparece no site, por ordem de importância. */
export type HideReasonCode =
  | 'archived'
  | 'draft'
  | 'scheduled'
  | 'categoryInactive'
  | 'noPhoto'
  | 'noStock'

export type HideReason = { code: HideReasonCode; date?: string }

/** Peça já "traduzida" para o que o site mostra (preço, categoria, fotos). */
export type PreviewItem = {
  id: string
  /** Modelo original, para abrir o diálogo de edição. */
  model: ProductModel
  /** Favoritos (só números agregados); ausente quando a API não manda (não admin). */
  favorites?: WithFavorites['favorites']
  slug: string
  name: string
  description: string | null
  /** Decimal com 2 casas, como o site recebe ("89.90"). */
  price: string
  categoryId: string
  categoryName: string
  featured: boolean
  sortOrder: number
  publishedAt: string | null
  images: { url: string; alt?: string; focusX?: number; focusY?: number }[]
  /** Preço promocional vigente (decimal com 2 casas); o previewer só o mostra se vier preenchido. */
  promotionPrice?: string | null
}

export type HiddenItem = { item: PreviewItem; reasons: HideReason[] }

export type SitePreview = {
  /** O que o público vê, já na ordem do site. */
  visible: PreviewItem[]
  /** O que ficaria de fora, com os motivos. */
  hidden: HiddenItem[]
}

/** Ordem do site: destaque, ordem manual, publicação mais recente, slug. */
export function compareSiteOrder(a: PreviewItem, b: PreviewItem): number {
  if (a.featured !== b.featured) return a.featured ? -1 : 1
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
  const at = a.publishedAt ? new Date(a.publishedAt).getTime() : 0
  const bt = b.publishedAt ? new Date(b.publishedAt).getTime() : 0
  if (at !== bt) return bt - at
  if (a.slug === b.slug) return 0
  return a.slug < b.slug ? -1 : 1
}

/** A listagem admin traz a promoção vigente (mesmo DTO da vitrine). */
export type WithPromotion = { promotion?: PublicCatalogPromotionDto | null }

/** Mesma regra do site (isPromotionLive): sem promoção, esgotada ou vencida mostra só o preço. */
function livePromotionPrice(
  promotion: PublicCatalogPromotionDto | null | undefined,
  now: Date
): string | null {
  if (!promotion) return null
  if (promotion.remaining !== null && promotion.remaining <= 0) return null
  if (Date.parse(promotion.endsAt) <= now.getTime()) return null
  return Number(promotion.price).toFixed(2)
}

type BuildInput = {
  models: (ProductModel & WithFavorites & WithPromotion)[]
  categories: Category[]
  summary: Pick<ProductSummaryRow, 'modelId' | 'status' | 'count'>[]
  now?: Date
}

/** Separa o que aparece no site do que não aparece (e por quê). */
export function buildSitePreview({
  models,
  categories,
  summary,
  now = new Date()
}: BuildInput): SitePreview {
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const available = new Map<string, number>()
  for (const row of summary) {
    if (row.status === 'IN_STOCK' || row.status === 'ASSIGNED') {
      available.set(row.modelId, (available.get(row.modelId) ?? 0) + row.count)
    }
  }

  const visible: PreviewItem[] = []
  const hidden: HiddenItem[] = []

  for (const model of models) {
    const category = categoryById.get(model.categoryId)
    const item: PreviewItem = {
      id: model.id,
      model,
      favorites: model.favorites,
      slug: model.slug ?? '',
      name: model.name.value,
      description: model.description?.value || null,
      price: Number(model.suggestedPrice.value).toFixed(2),
      categoryId: model.categoryId,
      categoryName: category?.name.value ?? '—',
      featured: model.isFeatured,
      sortOrder: model.sortOrder,
      publishedAt: model.publishedAt,
      promotionPrice: livePromotionPrice(model.promotion, now),
      images: (model.images ?? []).map((image) => ({
        url: image.url,
        focusX: image.focusX,
        focusY: image.focusY,
        ...(image.alt ? { alt: image.alt } : {})
      }))
    }

    const reasons: HideReason[] = []
    if (model.status === 'ARCHIVED') reasons.push({ code: 'archived' })
    if (!model.publishedAt) reasons.push({ code: 'draft' })
    else if (new Date(model.publishedAt).getTime() > now.getTime()) {
      reasons.push({ code: 'scheduled', date: model.publishedAt })
    }
    // Sem categoria conhecida equivale ao JOIN do site: não passa.
    if (category?.status !== 'ACTIVE')
      reasons.push({ code: 'categoryInactive' })
    if (item.images.length === 0) reasons.push({ code: 'noPhoto' })
    if ((available.get(model.id) ?? 0) === 0) reasons.push({ code: 'noStock' })

    if (reasons.length === 0) visible.push(item)
    else hidden.push({ item, reasons })
  }

  visible.sort(compareSiteOrder)
  hidden.sort((a, b) => a.item.name.localeCompare(b.item.name))
  return { visible, hidden }
}

/** Faixa de destaques da home: só destaques visíveis, até o limite. */
export function homeFeatured(
  visible: PreviewItem[],
  limit: number = HOME_FEATURED_LIMIT
) {
  const all = visible.filter((item) => item.featured)
  return {
    shown: all.slice(0, limit),
    total: all.length,
    overflow: Math.max(0, all.length - limit),
    limit
  }
}

/** Categorias que o site lista: só as que têm peça visível, por nome. */
export function siteCategories(visible: PreviewItem[]) {
  const byId = new Map<string, string>()
  for (const item of visible) byId.set(item.categoryId, item.categoryName)
  return [...byId.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Texto de busca como o site normaliza: sem controles, espaços únicos, até 80. */
export function normalizeQuery(raw: string | undefined): string {
  return Array.from(
    (raw ?? '')
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  )
    .slice(0, MAX_QUERY_LENGTH)
    .join('')
    .trim()
}

export type CatalogFilter = {
  categoryId?: string
  q?: string
  page?: number
  pageSize?: number
}

/** Uma página de /catalogo: filtro por categoria, busca (nome ou descrição) e paginação. */
export function catalogPageOf(
  visible: PreviewItem[],
  { categoryId, q, page = 1, pageSize = CATALOG_PAGE_SIZE }: CatalogFilter
) {
  const needle = normalizeQuery(q).toLowerCase()
  const matching = visible.filter(
    (item) =>
      (!categoryId || item.categoryId === categoryId) &&
      (!needle ||
        item.name.toLowerCase().includes(needle) ||
        (item.description ?? '').toLowerCase().includes(needle))
  )
  const pages = Math.max(1, Math.ceil(matching.length / pageSize))
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pages)
  return {
    items: matching.slice((current - 1) * pageSize, current * pageSize),
    total: matching.length,
    page: current,
    pages
  }
}

export type SortOrderChange = { id: string; sortOrder: number }

/**
 * Move `id` para antes/depois de `targetId` dentro de um grupo (já na ordem
 * atual) e renumera o grupo de 1 a n. Devolve só o que mudou de valor, para
 * gravar o mínimo de PATCH.
 */
export function reorderGroup(
  group: { id: string; sortOrder: number }[],
  id: string,
  targetId: string,
  placement: 'before' | 'after'
): SortOrderChange[] {
  if (id === targetId) return []
  const moving = group.find((entry) => entry.id === id)
  if (!moving || !group.some((entry) => entry.id === targetId)) return []
  const rest = group.filter((entry) => entry.id !== id)
  const at = rest.findIndex((entry) => entry.id === targetId)
  rest.splice(placement === 'before' ? at : at + 1, 0, moving)
  const changes: SortOrderChange[] = []
  rest.forEach((entry, index) => {
    if (entry.sortOrder !== index + 1) {
      changes.push({ id: entry.id, sortOrder: index + 1 })
    }
  })
  return changes
}

/** Vizinho imediato do mesmo grupo (destaque ou não) numa lista já ordenada. */
export function neighborInGroup(
  list: PreviewItem[],
  id: string,
  direction: 'previous' | 'next'
): string | null {
  const index = list.findIndex((item) => item.id === id)
  if (index < 0) return null
  const featured = list[index].featured
  const step = direction === 'next' ? 1 : -1
  for (let i = index + step; i >= 0 && i < list.length; i += step) {
    if (list[i].featured === featured) return list[i].id
  }
  return null
}

/** Preço como o site mostra (R$ 89,90). */
const brl = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})
export function formatSitePrice(price: string): string {
  const value = Number(price)
  return Number.isFinite(value) ? brl.format(value) : price
}
