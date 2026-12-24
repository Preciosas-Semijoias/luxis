import { getPublicSiteSettings, listPublicCatalogFeatured } from '@/api'
import type { PublicCatalogItemDto } from '@/api/model'
import { brand } from '@/config/brand'
import { buildWhatsappUrl } from './whatsapp'
import { serverFetchOptions } from './server-fetch'

export type SiteSettings = {
  // Numero cru do backend (para montar links com mensagem); null se invalido/ausente.
  whatsappNumber: string | null
  // Link wa.me pronto; null quando nao ha numero (ou o backend falhou).
  whatsappUrl: string | null
  instagramUrl: string
}

const FALLBACK_SETTINGS: SiteSettings = {
  whatsappNumber: null,
  whatsappUrl: null,
  instagramUrl: brand.links.instagram
}

// Configuracoes publicas do site; qualquer falha cai no fallback (brand.ts, sem WhatsApp).
export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const res = await getPublicSiteSettings(serverFetchOptions())
    if (res.status !== 200) return FALLBACK_SETTINGS
    const { adminWhatsapp, instagramUrl } = res.data
    const whatsappUrl = buildWhatsappUrl(adminWhatsapp)
    return {
      whatsappNumber: whatsappUrl ? adminWhatsapp : null,
      whatsappUrl,
      instagramUrl: /^https:\/\//.test(instagramUrl ?? '')
        ? instagramUrl
        : brand.links.instagram
    }
  } catch {
    return FALLBACK_SETTINGS
  }
}

// Destaques do catalogo; lista vazia se o backend estiver fora do ar.
export async function getFeaturedItems(
  limit = 4
): Promise<PublicCatalogItemDto[]> {
  try {
    const res = await listPublicCatalogFeatured({ limit }, serverFetchOptions())
    if (res.status !== 200 || !Array.isArray(res.data)) return []
    return res.data
  } catch {
    return []
  }
}

// Cadastro de revendedora no painel. Padrao: a propria pagina informativa.
export function getResellerSignupUrl(): string {
  return process.env.NEXT_PUBLIC_ADMIN_SIGNUP_URL || '/seja-revendedora'
}

export const isExternalUrl = (url: string) => /^https?:\/\//.test(url)
