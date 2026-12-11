// @vitest-environment jsdom
import { screen, within } from '@testing-library/react'
import { createTranslator } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicCatalogItemDto } from '@/api/model'
import { renderIntl } from '@/components/test-utils'
import messages from '@/messages/pt-BR.json'

const api = vi.hoisted(() => ({
  listPublicCatalog: vi.fn(),
  listPublicCategories: vi.fn(),
  getPublicCatalogItem: vi.fn(),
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

const notFoundError = new Error('NEXT_NOT_FOUND')
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw notFoundError
  },
  permanentRedirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`)
  },
  // O carrinho (client) usa o roteador.
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() })
}))

const UUID = '3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b'
const params = Promise.resolve({ locale: 'pt-BR' })

const item: PublicCatalogItemDto = {
  slug: 'colar-estrela',
  name: 'Colar Estrela',
  description: 'Banhado a ouro 18k.',
  price: '129.90',
  category: { id: UUID, name: 'Colares' },
  images: [
    {
      url: 'https://cdn.example.test/demo/estrela.jpg',
      alt: 'Colar dourado',
      focusX: 50,
      focusY: 50
    }
  ],
  available: true,
  featured: false,
  promotion: null
}

const settingsOk = {
  status: 200,
  data: {
    adminWhatsapp: '5511999998888',
    instagramUrl: 'https://www.instagram.com/outra/',
    businessName: 'Marca'
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://exemplo.com.br')
  api.getPublicSiteSettings.mockResolvedValue(settingsOk)
  api.listPublicCategories.mockResolvedValue({
    status: 200,
    data: [{ id: UUID, name: 'Colares' }]
  })
})

describe('/catalogo', () => {
  const render = async (searchParams: Record<string, string> = {}) => {
    const { default: CatalogPage } = await import(
      './[locale]/catalogo/(lista)/page'
    )
    renderIntl(
      await CatalogPage({ params, searchParams: Promise.resolve(searchParams) })
    )
  }

  it('lista as pecas com chips, busca e paginacao', async () => {
    api.listPublicCatalog.mockResolvedValue({
      status: 200,
      data: { items: [item], total: 30, page: 2, limit: 12 }
    })
    await render({ page: '2', category: UUID, q: ' colar ' })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Catálogo'
    )
    const card = screen.getByRole('link', { name: /Colar Estrela R\$/ })
    expect(card.getAttribute('href')).toBe('/catalogo/colar-estrela')
    expect(card.textContent).toContain('R$')

    // Chip ativo marcado e busca preenchida.
    const chip = screen.getByRole('link', { name: 'Colares' })
    expect(chip.getAttribute('aria-current')).toBe('page')
    expect(chip.getAttribute('href')).toBe(`/catalogo?category=${UUID}&q=colar`)
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(
      'colar'
    )
    expect(screen.getByRole('searchbox').getAttribute('maxlength')).toBe('80')

    const nav = screen.getByRole('navigation', {
      name: 'Paginação do catálogo'
    })
    expect(
      within(nav)
        .getByRole('link', { name: 'Página anterior' })
        .getAttribute('href')
    ).toBe(`/catalogo?category=${UUID}&q=colar`)
    expect(
      within(nav)
        .getByRole('link', { name: 'Próxima página' })
        .getAttribute('href')
    ).toBe(`/catalogo?category=${UUID}&q=colar&page=3`)

    // Backend recebeu os parametros normalizados.
    expect(api.listPublicCatalog.mock.calls[0][0]).toEqual({
      category: UUID,
      q: 'colar',
      page: 2,
      limit: 12
    })
  })

  it('ignora parametros invalidos', async () => {
    api.listPublicCatalog.mockResolvedValue({
      status: 200,
      data: { items: [item], total: 1, page: 1, limit: 12 }
    })
    await render({ page: '-3', category: 'aneis' })
    expect(api.listPublicCatalog.mock.calls[0][0]).toEqual({
      page: 1,
      limit: 12
    })
  })

  it('estado vazio', async () => {
    api.listPublicCatalog.mockResolvedValue({
      status: 200,
      data: { items: [], total: 0, page: 1, limit: 12 }
    })
    await render({ q: 'xyz' })
    expect(screen.getByText('Nenhuma peça encontrada')).toBeTruthy()
    expect(
      screen.queryByRole('navigation', { name: 'Paginação do catálogo' })
    ).toBeNull()
  })

  describe('campanha', () => {
    const campaign = {
      slug: 'natal',
      name: 'Natal Preciosas',
      headerMode: 'TEXT',
      heroSide: null,
      title: 'Natal brilhante',
      subtitle: 'Presentes que ficam',
      buttonLabel: null,
      desktopImage: null,
      mobileImage: null,
      home: { title: null, text: null, desktopImage: null, mobileImage: null },
      theme: {},
      endsAt: '2026-12-26T00:00:00.000Z'
    }

    it('com campanha ativa o cabeçalho é o da campanha (h1 único)', async () => {
      api.getActiveCampaign.mockResolvedValue({ status: 200, data: campaign })
      api.listPublicCatalog.mockResolvedValue({
        status: 200,
        data: { items: [item], total: 1, page: 1, limit: 12 }
      })
      await render()
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'Natal brilhante'
      )
      expect(screen.getByText('Presentes que ficam')).toBeTruthy()
    })

    it('?campanha=natal repassa o filtro e mantém nos chips e na busca', async () => {
      api.getActiveCampaign.mockResolvedValue({ status: 200, data: campaign })
      api.listPublicCatalog.mockResolvedValue({
        status: 200,
        data: { items: [item], total: 1, page: 1, limit: 12 }
      })
      await render({ campanha: 'natal' })
      expect(api.listPublicCatalog.mock.calls[0][0]).toEqual({
        page: 1,
        limit: 12,
        campaign: 'natal'
      })
      expect(
        screen.getByRole('link', { name: 'Colares' }).getAttribute('href')
      ).toBe(`/catalogo?category=${UUID}&campanha=natal`)
      expect(
        (document.querySelector('input[name="campanha"]') as HTMLInputElement)
          .value
      ).toBe('natal')
      expect(screen.getByRole('link', { name: 'Limpar filtros' })).toBeTruthy()
    })

    it('?campanha=desconhecida mostra o estado vazio', async () => {
      api.getActiveCampaign.mockResolvedValue({ status: 200, data: null })
      api.listPublicCatalog.mockResolvedValue({
        status: 200,
        data: { items: [], total: 0, page: 1, limit: 12 }
      })
      await render({ campanha: 'desconhecida' })
      expect(api.listPublicCatalog.mock.calls[0][0]).toEqual({
        page: 1,
        limit: 12,
        campaign: 'desconhecida'
      })
      expect(screen.getByText('Nenhuma peça encontrada')).toBeTruthy()
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'Catálogo'
      )
    })

    it('falha ao buscar a campanha não derruba a página', async () => {
      api.getActiveCampaign.mockRejectedValue(new Error('ECONNREFUSED'))
      api.listPublicCatalog.mockResolvedValue({
        status: 200,
        data: { items: [item], total: 1, page: 1, limit: 12 }
      })
      await render()
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        'Catálogo'
      )
      expect(screen.getByRole('link', { name: /Colar Estrela/ })).toBeTruthy()
    })
  })

  it('backend fora do ar mostra mensagem amigavel sem quebrar', async () => {
    api.listPublicCatalog.mockRejectedValue(new Error('ECONNREFUSED'))
    api.listPublicCategories.mockRejectedValue(new Error('ECONNREFUSED'))
    api.getPublicSiteSettings.mockRejectedValue(new Error('ECONNREFUSED'))
    await render()
    expect(
      screen.getByText('Não conseguimos carregar o catálogo agora')
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver no Instagram' })).toBeTruthy()
  })
})

describe('/catalogo/[slug]', () => {
  const props = (slug: string) => ({
    params: Promise.resolve({ locale: 'pt-BR', slug })
  })

  it('mostra a peca, o botao de WhatsApp com mensagem e o JSON-LD', async () => {
    api.getPublicCatalogItem.mockResolvedValue({ status: 200, data: item })
    const { default: ProductPage } = await import(
      './[locale]/catalogo/[slug]/page'
    )
    const { container } = renderIntl(await ProductPage(props('colar-estrela')))

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Colar Estrela'
    )
    expect(screen.getByText(/R\$\s*129,90/)).toBeTruthy()
    expect(screen.getByText('Banhado a ouro 18k.')).toBeTruthy()
    expect(screen.getByText('Disponível')).toBeTruthy()

    // CTA principal: carrinho; WhatsApp direto vira alternativa.
    expect(screen.queryByRole('button', { name: 'Quero esta peça' })).toBeNull()
    expect(
      screen.getByRole('button', { name: /Adicionar ao carrinho/ })
    ).toBeTruthy()
    const buy = screen.getByRole('link', { name: 'Falar direto com a loja' })
    const href = buy.getAttribute('href') ?? ''
    expect(href.startsWith('https://wa.me/5511999998888?text=')).toBe(true)
    const text = decodeURIComponent(href.split('?text=')[1])
    expect(text).toContain('Colar Estrela')
    expect(text).toContain('https://exemplo.com.br/catalogo/colar-estrela')

    const ld = JSON.parse(
      container.querySelector('script[type="application/ld+json"]')
        ?.textContent ?? '{}'
    )
    expect(ld['@type']).toBe('Product')
    expect(ld.offers.priceCurrency).toBe('BRL')
  })

  it('link antigo de modelo unido redireciona (308) para o slug canônico', async () => {
    api.getPublicCatalogItem.mockResolvedValue({ status: 200, data: item })
    const { default: ProductPage } = await import(
      './[locale]/catalogo/[slug]/page'
    )
    await expect(ProductPage(props('colar-estrela-2'))).rejects.toThrow(
      'NEXT_REDIRECT:/catalogo/colar-estrela'
    )
  })

  it('sem WhatsApp oferece o Instagram', async () => {
    api.getPublicCatalogItem.mockResolvedValue({ status: 200, data: item })
    api.getPublicSiteSettings.mockRejectedValue(new Error('x'))
    const { default: ProductPage } = await import(
      './[locale]/catalogo/[slug]/page'
    )
    renderIntl(await ProductPage(props('colar-estrela')))
    expect(
      screen.queryByRole('link', { name: 'Falar direto com a loja' })
    ).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Pedir pelo Instagram' })
    ).toBeTruthy()
  })

  it('404 do backend vira notFound()', async () => {
    api.getPublicCatalogItem.mockResolvedValue({ status: 404 })
    const { default: ProductPage } = await import(
      './[locale]/catalogo/[slug]/page'
    )
    await expect(ProductPage(props('nao-existe'))).rejects.toBe(notFoundError)
  })

  it('backend fora do ar mostra erro amigavel (nao 404)', async () => {
    api.getPublicCatalogItem.mockRejectedValue(new Error('ECONNREFUSED'))
    const { default: ProductPage } = await import(
      './[locale]/catalogo/[slug]/page'
    )
    renderIntl(await ProductPage(props('colar-estrela')))
    expect(
      screen.getByText('Não conseguimos carregar esta peça agora')
    ).toBeTruthy()
  })

  it('generateMetadata: titulo, Open Graph com a primeira imagem e canonical', async () => {
    api.getPublicCatalogItem.mockResolvedValue({ status: 200, data: item })
    const { generateMetadata } = await import('./[locale]/catalogo/[slug]/page')
    const meta = await generateMetadata(props('colar-estrela'))
    expect(meta.title).toBe('Colar Estrela')
    expect(meta.alternates?.canonical).toBe(
      'https://exemplo.com.br/catalogo/colar-estrela'
    )
    expect(meta.openGraph?.images).toEqual([
      {
        url: 'https://cdn.example.test/demo/estrela.jpg',
        alt: 'Colar dourado'
      }
    ])
  })
})
