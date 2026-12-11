import { beforeEach, describe, expect, it, vi } from 'vitest'

const data = vi.hoisted(() => ({ listAllCatalogSlugs: vi.fn() }))
vi.mock('./_lib/catalog-data', () => data)

import robots from './robots'
import sitemap from './sitemap'

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://exemplo.com.br')
})

describe('sitemap', () => {
  it('inclui estaticas, catalogo e cada peca', async () => {
    data.listAllCatalogSlugs.mockResolvedValue(['colar-estrela', 'anel-lua'])
    const urls = (await sitemap()).map((e) => e.url)
    expect(urls).toContain('https://exemplo.com.br')
    expect(urls).toContain('https://exemplo.com.br/catalogo')
    expect(urls).toContain('https://exemplo.com.br/sobre')
    expect(urls).toContain('https://exemplo.com.br/catalogo/colar-estrela')
    expect(urls).toContain('https://exemplo.com.br/catalogo/anel-lua')
  })
  it('sem backend sai so com as estaticas', async () => {
    data.listAllCatalogSlugs.mockResolvedValue([])
    const urls = (await sitemap()).map((e) => e.url)
    expect(urls).toHaveLength(7)
    expect(urls.some((u) => u.includes('/carrinho'))).toBe(false)
    expect(urls.every((u) => !u.includes('/catalogo/'))).toBe(true)
  })
})

describe('robots', () => {
  it('permite tudo e aponta o sitemap', () => {
    expect(robots()).toEqual({
      rules: { userAgent: '*', allow: '/' },
      sitemap: 'https://exemplo.com.br/sitemap.xml'
    })
  })
})
