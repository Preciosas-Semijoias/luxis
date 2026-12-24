import type { ProductModel } from '@/lib/api-types'

/** Estado de publicação de um modelo no catálogo. */
export type PublicationState = 'published' | 'scheduled' | 'draft'

/** Publicado (data passada), agendado (data futura) ou rascunho (sem data). */
export function publicationState(
  model: Pick<ProductModel, 'publishedAt'>,
  now: Date = new Date()
): PublicationState {
  if (!model.publishedAt) return 'draft'
  return new Date(model.publishedAt).getTime() > now.getTime()
    ? 'scheduled'
    : 'published'
}

const DEFAULT_SITE_URL = 'http://localhost:3002'

function siteBase(rawBase: string | undefined): string {
  const raw = rawBase?.trim()
  return raw && /^https?:\/\//.test(raw)
    ? raw.replace(/\/+$/, '')
    : DEFAULT_SITE_URL
}

/**
 * Endereço público do modelo no site (`/catalogo/<slug>`). Mesma convenção do
 * `site/`: `NEXT_PUBLIC_SITE_URL` (http/https) ou o padrão local, sem barra
 * final. Devolve null quando o modelo ainda não tem slug.
 */
export function siteCatalogUrl(
  slug: string | undefined,
  rawBase: string | undefined = process.env.NEXT_PUBLIC_SITE_URL
): string | null {
  if (!slug) return null
  return `${siteBase(rawBase)}/catalogo/${encodeURIComponent(slug)}`
}

/** Endereço do catálogo da revendedora no site (`/r/<código>`). */
export function siteResellerCatalogUrl(
  code: string,
  rawBase: string | undefined = process.env.NEXT_PUBLIC_SITE_URL
): string {
  return `${siteBase(rawBase)}/r/${encodeURIComponent(code)}`
}
