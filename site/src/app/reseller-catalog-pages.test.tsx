// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { createTranslator } from 'next-intl'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicCatalogItemDto } from '@/api/model'
import { CatalogScopeProvider } from '@/components/scope/CatalogScopeProvider'
import { renderIntl } from '@/components/test-utils'
import messages from '@/messages/pt-BR.json'

const api = vi.hoisted(() => ({
  getPublicResellerCatalog: vi.fn(),
  listPublicResellerCatalogItems: vi.fn(),
  listPublicResellerCatalogCategories: vi.fn(),
  getPublicResellerCatalogItem: vi.fn(),
  getPublicSiteSettings: vi.fn(),
  getActiveCampaign: vi.fn()
}))
vi.mock('@/api', () => api)

vi.mock('next-intl/server', () => ({
  setRequestLocale: () => undefined,
  getTranslations: async (arg: string | { namespace: string }) =>
    createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: (typeof arg === 'string'
        ? arg
        : arg.namespace) as keyof typeof messages
    })
}))

let pathname = '/'
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  unstable_rethrow: () => undefined,
  permanentRedirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`)
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() })
}))

const CODE = 'abcdefgh2345'
const UUID = '3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b'

const item: PublicCatalogItemDto = {
  slug: 'colar-estrela',
  name: 'Colar Estrela',
  description: 'Banhado a ouro 18k.',
  price: '129.90',
  category: { id: UUID, name: 'Colares' },
  images: [],
  available: true,
  featured: false,
  promotion: null
}

const campaign = {
  slug: 'natal',
  name: 'Natal Preciosas',
  headerMode: 'TEXT',
  heroSide: null,
  title: 'Natal brilhante',
  subtitle: 'Presentes que ficam',
  buttonLabel: 'Ver presentes',
  desktopImage: null,
  mobileImage: null,
  home: { title: null, text: null, desktopImage: null, mobileImage: null },
  theme: {},
  endsAt: '2026-12-26T00:00:00.000Z'
}

const page = (items: PublicCatalogItemDto[], total = items.length) => ({
  status: 200,
  data: { items, total, page: 1, limit: 12 }
})

beforeEach(() => {
  vi.resetAllMocks()
  window.sessionStorage.clear()
  pathname = `/r/${CODE}`
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://exemplo.com.br')
  api.getPublicResellerCatalog.mockResolvedValue({
    status: 200,
    data: { resellerName: 'Ana' }
  })
  api.listPublicResellerCatalogItems.mockResolvedValue(page([item], 30))
  api.listPublicResellerCatalogCategories.mockResolvedValue({
    status: 200,
    data: [{ id: UUID, name: 'Colares' }]
  })
  api.getPublicResellerCatalogItem.mockResolvedValue({
    status: 200,
    data: item
  })
  api.getPublicSiteSettings.mockResolvedValue({
    status: 200,
    data: {
      adminWhatsapp: '5511999998888',
      instagramUrl: 'https://www.instagram.com/outra/',
      businessName: 'Marca'
    }
  })
  api.getActiveCampaign.mockResolvedValue({ status: 200, data: null })
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

const show = (ui: ReactElement) =>
  renderIntl(<CatalogScopeProvider>{ui}</CatalogScopeProvider>)

const hrefs = () =>
  Array.from(document.querySelectorAll('a[href], form[action]')).map(
    (el) => el.getAttribute('href') ?? el.getAttribute('action') ?? ''
  )

const assertInScope = () => {
  for (const href of hrefs()) {
    expect(href).not.toMatch(/^\/catalogo/)
    expect(href).not.toBe('/carrinho')
  }
}

const listPage = () => import('./[locale]/r/[code]/page')
const itemPage = () => import('./[locale]/r/[code]/[slug]/page')

const listProps = (searchParams: Record<string, string> = {}) => ({
  params: Promise.resolve({ locale: 'pt-BR', code: CODE }),
  searchParams: Promise.resolve(searchParams)
})
const itemProps = (slug: string) => ({
  params: Promise.resolve({ locale: 'pt-BR', code: CODE, slug })
})

describe('/r/[code]', () => {
  const render = async (searchParams?: Record<string, string>) =>
    show(await (await listPage()).default(listProps(searchParams)))

  it('título com o nome e nenhum link sai do escopo', async () => {
    await render({ q: 'colar' })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Peças disponíveis com Ana'
    )
    expect(
      screen
        .getByRole('link', { name: /Colar Estrela R\$/ })
        .getAttribute('href')
    ).toBe(`/r/${CODE}/colar-estrela`)
    expect(
      screen.getByRole('link', { name: 'Colares' }).getAttribute('href')
    ).toBe(`/r/${CODE}?category=${UUID}&q=colar`)
    expect(screen.getByRole('search').getAttribute('action')).toBe(`/r/${CODE}`)
    expect(
      screen.getByRole('link', { name: 'Próxima página' }).getAttribute('href')
    ).toBe(`/r/${CODE}?q=colar&page=2`)
    expect(
      screen.getByRole('link', { name: 'Limpar filtros' }).getAttribute('href')
    ).toBe(`/r/${CODE}`)
    assertInScope()
    expect(
      api.listPublicResellerCatalogItems.mock.calls[0].slice(0, 2)
    ).toEqual([CODE, { q: 'colar', page: 1, limit: 12 }])
  })

  it('com campanha: cabeçalho dela e a frase acima dos filtros', async () => {
    api.getActiveCampaign.mockResolvedValue({ status: 200, data: campaign })
    await render({ campanha: 'natal' })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Natal brilhante'
    )
    expect(screen.getByText('Peças disponíveis com Ana')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Ver presentes' }).getAttribute('href')
    ).toBe(`/r/${CODE}?campanha=natal`)
    expect(api.listPublicResellerCatalogItems.mock.calls[0][1]).toEqual({
      campaign: 'natal',
      page: 1,
      limit: 12
    })
    assertInScope()
  })

  it('estoque vazio: estado vazio da listagem, sem sair do escopo', async () => {
    api.listPublicResellerCatalogItems.mockResolvedValue(page([]))
    await render({ q: 'xyz' })
    expect(screen.getByText('Nenhuma peça encontrada')).toBeTruthy()
    assertInScope()
  })

  it.each([
    [
      'vazio',
      page([]),
      'Não há peças disponíveis no momento. Fale com quem te enviou.'
    ],
    [
      'erro',
      { status: 500, data: null },
      'Estamos com uma instabilidade. Tente novamente em alguns instantes ou fale com quem te enviou.'
    ]
  ])('estado %s não oferece o Instagram', async (_name, reply, text) => {
    api.listPublicResellerCatalogItems.mockResolvedValue(reply)
    await render()
    expect(screen.getByText(text)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/instagram/i)
    expect(hrefs().join()).not.toContain('instagram')
  })

  it('peça com slug `carrinho` não leva ao carrinho do link', async () => {
    api.listPublicResellerCatalogItems.mockResolvedValue(
      page([{ ...item, slug: 'carrinho', name: 'Carrinho' }])
    )
    await render()
    expect(
      screen.getByRole('link', { name: /Carrinho R\$/ }).getAttribute('href')
    ).toBe('/catalogo/carrinho')
  })

  it.each([400, 404, 414])(
    'link inválido (%i) mostra o aviso',
    async (status) => {
      api.getPublicResellerCatalog.mockResolvedValue({ status })
      await render()
      expect(
        screen.getByText(
          'Este catálogo não está mais disponível. Fale com quem te enviou.'
        )
      ).toBeTruthy()
      expect(screen.queryByRole('link')).toBeNull()
      expect(api.listPublicResellerCatalogItems).not.toHaveBeenCalled()
    }
  )

  it('código malformado nem chega ao backend', async () => {
    const { getResellerCatalog } = await import('./_lib/reseller-catalog-data')
    await expect(getResellerCatalog('..')).resolves.toEqual({
      state: 'not-found'
    })
    await expect(getResellerCatalog('a'.repeat(200))).resolves.toEqual({
      state: 'not-found'
    })
    expect(api.getPublicResellerCatalog).not.toHaveBeenCalled()
  })

  it('o link é consultado sem cache, com o segredo e o limite de espera', async () => {
    vi.stubEnv('SITE_PROXY_SECRET', 's3gredo')
    const { getResellerCatalog } = await import('./_lib/reseller-catalog-data')
    await expect(getResellerCatalog(CODE)).resolves.toEqual({
      state: 'found',
      name: 'Ana'
    })
    const [code, options] = api.getPublicResellerCatalog.mock.calls[0]
    expect(code).toBe(CODE)
    expect(options.cache).toBe('no-store')
    expect(options).not.toHaveProperty('next')
    expect(options.signal).toBeInstanceOf(AbortSignal)
    expect(options.headers).toEqual({ 'x-preciosas-proxy-secret': 's3gredo' })
  })

  it('nenhuma busca do link fica em cache (sem next.revalidate)', async () => {
    vi.stubEnv('SITE_PROXY_SECRET', 's3gredo')
    const data = await import('./_lib/reseller-catalog-data')
    await data.getResellerCatalog(CODE)
    await data.getResellerCatalogPage(CODE, { page: 1 } as never)
    await data.getResellerCategories(CODE)
    await data.getResellerCatalogItem(CODE, 'colar-estrela')
    for (const call of [
      api.getPublicResellerCatalog,
      api.listPublicResellerCatalogItems,
      api.listPublicResellerCatalogCategories,
      api.getPublicResellerCatalogItem
    ]) {
      const options = call.mock.calls[0].at(-1)
      expect(options.cache).toBe('no-store')
      expect(options).not.toHaveProperty('next')
      expect(options.signal).toBeInstanceOf(AbortSignal)
      expect(options.headers).toEqual({ 'x-preciosas-proxy-secret': 's3gredo' })
    }
  })

  it.each([
    [
      '500',
      () => api.getPublicResellerCatalog.mockResolvedValue({ status: 500 })
    ],
    [
      '429',
      () => api.getPublicResellerCatalog.mockResolvedValue({ status: 429 })
    ],
    [
      'rede',
      () => api.getPublicResellerCatalog.mockRejectedValue(new Error('x'))
    ]
  ])('backend com falha (%s) é erro, não link inválido', async (_, fail) => {
    fail()
    await render()
    expect(
      screen.getByText('Não conseguimos carregar o catálogo agora')
    ).toBeTruthy()
    assertInScope()
  })

  it('noindex, sem canonical', async () => {
    const meta = await (await listPage()).generateMetadata(listProps())
    expect(meta.robots).toEqual({ index: false, follow: false })
    expect(meta.alternates).toBeUndefined()
    expect(meta.title).toBe('Peças disponíveis com Ana')
  })
})

describe('/r/[code]/[slug]', () => {
  const render = async (slug: string) =>
    show(await (await itemPage()).default(itemProps(slug)))

  it('mostra a peça sem JSON-LD e volta para a lista dela', async () => {
    pathname = `/r/${CODE}/colar-estrela`
    const { container } = await render('colar-estrela')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Colar Estrela'
    )
    expect(
      screen
        .getByRole('link', { name: 'Voltar ao catálogo' })
        .getAttribute('href')
    ).toBe(`/r/${CODE}`)
    expect(container.querySelector('script')).toBeNull()
    assertInScope()
  })

  it('peça fora do estoque mostra o aviso dela e volta para a lista', async () => {
    api.getPublicResellerCatalogItem.mockResolvedValue({ status: 404 })
    await render('colar-estrela')
    expect(screen.getByText('Esta peça não está mais disponível')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Ver catálogo' }).getAttribute('href')
    ).toBe(`/r/${CODE}`)
  })

  it('link inválido mostra o aviso do link', async () => {
    api.getPublicResellerCatalog.mockResolvedValue({ status: 404 })
    api.getPublicResellerCatalogItem.mockResolvedValue({ status: 404 })
    await render('colar-estrela')
    expect(
      screen.getByText(
        'Este catálogo não está mais disponível. Fale com quem te enviou.'
      )
    ).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('backend fora do ar: erro amigável', async () => {
    api.getPublicResellerCatalogItem.mockRejectedValue(new Error('x'))
    await render('colar-estrela')
    expect(
      screen.getByText('Não conseguimos carregar esta peça agora')
    ).toBeTruthy()
    assertInScope()
  })

  it('slug antigo redireciona dentro do link', async () => {
    await expect(
      (await itemPage()).default(itemProps('colar-estrela-2'))
    ).rejects.toThrow(`NEXT_REDIRECT:/r/${CODE}/colar-estrela`)
  })

  it('noindex, sem canonical', async () => {
    const meta = await (await itemPage()).generateMetadata(
      itemProps('colar-estrela')
    )
    expect(meta.robots).toEqual({ index: false, follow: false })
    expect(meta.alternates).toBeUndefined()
    expect(meta.title).toBe('Colar Estrela')
  })
})

describe('/r/[code]/carrinho', () => {
  const cartPage = () => import('./[locale]/r/[code]/carrinho/page')
  const render = async (code: string) => {
    pathname = `/r/${code}/carrinho`
    const params = Promise.resolve({ locale: 'pt-BR', code })
    return show(await (await cartPage()).default({ params }))
  }

  it.each([['abcdefgh234'], ['abcdefgh23451'], ['ABCDEFGH2345']])(
    'código malformado (%s) mostra o catálogo indisponível, sem carrinho',
    async (code) => {
      // um link anterior na mesma aba não pode valer aqui
      window.sessionStorage.setItem('preciosas-catalog-scope:v1', CODE)
      await render(code)
      expect(screen.getByRole('status').textContent).toBe(
        'Este catálogo não está mais disponível. Fale com quem te enviou.'
      )
      expect(screen.queryByRole('heading', { name: 'Carrinho' })).toBeNull()
      expect(screen.queryByRole('button')).toBeNull()
    }
  )

  it('código válido mostra o carrinho', async () => {
    await render(CODE)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      messages.Cart.title
    )
  })

  it('fica fora dos buscadores', async () => {
    const meta = await (await cartPage()).generateMetadata({
      params: Promise.resolve({ locale: 'pt-BR', code: CODE })
    })
    expect(meta.robots).toEqual({ index: false, follow: false })
  })
})
