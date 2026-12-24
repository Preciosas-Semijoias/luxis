import type { UUID } from 'crypto'

/** Linha de leitura do catálogo: já só com os campos que podem ficar públicos. */
export interface CatalogItemRow {
  /** Interno: serve para resolver a promoção; o DTO público não o expõe. */
  modelId: UUID
  slug: string
  name: string
  description: string | null
  suggestedPrice: string
  categoryId: string
  categoryName: string
  featured: boolean
  images: {
    url: string
    alt: string | null
    focusX: number
    focusY: number
  }[]
}

export interface ModelPriceRow {
  modelId: UUID
  categoryId: UUID
  suggestedPrice: string
}

export interface CatalogCategoryRow {
  id: string
  name: string
}

export interface CatalogListFilter {
  categoryId?: string
  q?: string
  /** Slug da campanha: só peças com promoção vigente ligada a ela (vazio se não estiver ativa em `campaignNow`). */
  campaignSlug?: string
  campaignNow?: Date
  /** Escopo do link: só peças com unidade ASSIGNED no estoque desta revendedora. */
  resellerId?: UUID
  page: number
  limit: number
}

/** Porta de leitura (somente consulta) do catálogo público. */
export interface CatalogQueryRepository {
  list(
    filter: CatalogListFilter
  ): Promise<{ items: CatalogItemRow[]; total: number }>
  featured(limit: number): Promise<CatalogItemRow[]>
  findBySlug(slug: string, resellerId?: UUID): Promise<CatalogItemRow | null>
  /** Itens visíveis com esses slugs vivos (sem seguir slug antigo), na ordem pedida. */
  findBySlugs(slugs: string[]): Promise<CatalogItemRow[]>
  /**
   * Itens visíveis cujo slug ANTIGO (renomeado pelo admin ou de modelo unido) é
   * um dos pedidos. Cada item traz o slug canônico; `formerSlug` é o pedido.
   */
  findByFormerSlugs(
    slugs: string[]
  ): Promise<{ formerSlug: string; row: CatalogItemRow }[]>
  listCategories(resellerId?: UUID): Promise<CatalogCategoryRow[]>
  /** Preço dos modelos hoje visíveis no site (mesma regra de visibilidade do catálogo). */
  findVisibleByModelIds(ids: UUID[]): Promise<ModelPriceRow[]>
  /** Preço dos modelos pelos ids, sem olhar visibilidade (ex.: arquivados). */
  findPricesByModelIds(ids: UUID[]): Promise<ModelPriceRow[]>
  /**
   * Peças disponíveis (ASSIGNED) do modelo em revendedoras dentro de `radiusKm`
   * de `at`, pela mesma regra de distância e elegibilidade do roteamento de
   * pedidos. Só a soma: nunca quem as tem.
   */
  regionStock(
    modelId: UUID,
    at: { lat: number; lng: number },
    radiusKm: number
  ): Promise<number>
}

export const CATALOG_QUERY_REPOSITORY = 'CatalogQueryRepository'
