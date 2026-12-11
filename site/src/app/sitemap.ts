import type { MetadataRoute } from 'next'
import { listAllCatalogSlugs } from './_lib/catalog-data'
import { absoluteUrl } from './_lib/site-url'

// Atualiza a cada 60 s, como o resto do catalogo.
export const revalidate = 60

const STATIC_PATHS = [
  '',
  '/catalogo',
  '/sobre',
  '/seja-revendedora',
  '/contato',
  '/politica-de-privacidade',
  '/termos'
]

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const slugs = await listAllCatalogSlugs()
  return [
    ...STATIC_PATHS.map((path) => ({ url: absoluteUrl(path) })),
    ...slugs.map((slug) => ({
      url: absoluteUrl(`/catalogo/${encodeURIComponent(slug)}`)
    }))
  ]
}
