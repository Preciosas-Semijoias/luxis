const DEFAULT_SITE_URL = 'http://localhost:3002'

// URL publica do site (canonical, sitemap, Open Graph), sem barra final.
export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (!raw || !/^https?:\/\//.test(raw)) return DEFAULT_SITE_URL
  return raw.replace(/\/+$/, '')
}

export const absoluteUrl = (path: string) => `${getSiteUrl()}${path}`
