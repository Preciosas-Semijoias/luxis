import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getActiveCampaignSafe } from './campaign-data'
import {
  getCatalogItem,
  getCatalogPage,
  getCategories,
  listAllCatalogSlugs
} from './catalog-data'
import { getFeaturedItems, getSiteSettings } from './site-data'

const SECRET = 'segredo-sintetico-do-proxy'
const fetchMock = vi.fn()

const searches = {
  getCatalogPage: () => getCatalogPage({ page: 1, q: 'anel', category: '' }),
  getCategories: () => getCategories(),
  getCatalogItem: () => getCatalogItem('anel-ouro'),
  listAllCatalogSlugs: () => listAllCatalogSlugs(),
  getSiteSettings: () => getSiteSettings(),
  getFeaturedItems: () => getFeaturedItems(),
  getActiveCampaignSafe: () => getActiveCampaignSafe()
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response('[]'))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

// O backend dá a estas buscas um teto próprio: sem o segredo, todas caem no
// balde de um único visitante (o IP do contêiner do site).
describe.each(Object.entries(searches))('%s', (_name, search) => {
  const headers = () => new Headers(fetchMock.mock.calls[0][1].headers)

  it('identifica o site ao backend sem mudar o cache', async () => {
    vi.stubEnv('SITE_PROXY_SECRET', SECRET)
    await search()

    expect(headers().get('x-preciosas-proxy-secret')).toBe(SECRET)
    expect(headers().get('x-preciosas-client-ip')).toBeNull()
    expect(fetchMock.mock.calls[0][1].next).toEqual({ revalidate: 60 })
  })

  it('sem segredo configurado não envia o cabeçalho', async () => {
    vi.stubEnv('SITE_PROXY_SECRET', '')
    await search()

    expect(headers().get('x-preciosas-proxy-secret')).toBeNull()
  })
})
