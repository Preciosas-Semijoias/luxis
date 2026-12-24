// @vitest-environment jsdom
import { screen, within } from '@testing-library/react'
import { createTranslator } from 'next-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicCatalogItemDto } from '@/api/model'
import { renderIntl } from '@/components/test-utils'
import { placeholderKeys } from '@/content/placeholders'
import messages from '@/messages/pt-BR.json'

const api = vi.hoisted(() => ({
  listPublicCatalogFeatured: vi.fn(),
  getPublicSiteSettings: vi.fn()
}))
vi.mock('@/api', () => api)

// next-intl/server precisa do contexto de requisicao do Next: aqui devolve o
// tradutor real com as mensagens de pt-BR.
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

// Importacoes estaticas por rota (o Vite nao resolve import dinamico com variavel).
const paginas = {
  sobre: () => import('./[locale]/sobre/page'),
  contato: () => import('./[locale]/contato/page'),
  'seja-revendedora': () => import('./[locale]/seja-revendedora/page'),
  'politica-de-privacidade': () =>
    import('./[locale]/politica-de-privacidade/page'),
  termos: () => import('./[locale]/termos/page')
}
const pagina = (rota: string) => paginas[rota as keyof typeof paginas]()

const params = Promise.resolve({ locale: 'pt-BR' })

const item: PublicCatalogItemDto = {
  slug: 'colar-estrela',
  name: 'Colar Estrela',
  description: null,
  price: '129.90',
  category: { id: 'c1', name: 'Colares' },
  images: [
    {
      url: 'https://cdn.example.test/demo/estrela.jpg',
      alt: 'Colar dourado',
      focusX: 50,
      focusY: 50
    }
  ],
  available: true,
  featured: true,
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
})

describe('Home com backend simulado', () => {
  it('mostra os destaques e os links de WhatsApp e Instagram', async () => {
    api.listPublicCatalogFeatured.mockResolvedValue({
      status: 200,
      data: [item]
    })
    api.getPublicSiteSettings.mockResolvedValue(settingsOk)
    const { default: HomePage } = await import('./[locale]/page')

    renderIntl(await HomePage({ params }))

    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy()
    const card = screen.getByRole('link', { name: /Colar Estrela/ })
    expect(card.getAttribute('href')).toBe('/catalogo/colar-estrela')
    expect(card.textContent).toContain('R$')
    expect(screen.queryByTestId('featured-skeleton')).toBeNull()
    const whats = screen.getAllByRole('link', { name: 'Falar no WhatsApp' })
    expect(whats[0].getAttribute('href')).toBe('https://wa.me/5511999998888')
    const insta = screen.getByRole('link', { name: 'Seguir no Instagram' })
    expect(insta.getAttribute('href')).toBe('https://www.instagram.com/outra/')
  })

  it('destaque em promoção mostra o preço promocional na home, como o catálogo', async () => {
    api.listPublicCatalogFeatured.mockResolvedValue({
      status: 200,
      data: [
        {
          ...item,
          promotion: {
            price: '99.90',
            endsAt: new Date(Date.now() + 3600_000).toISOString(),
            remaining: null
          }
        }
      ]
    })
    api.getPublicSiteSettings.mockResolvedValue(settingsOk)
    const { default: HomePage } = await import('./[locale]/page')

    renderIntl(await HomePage({ params }))

    const card = screen.getByRole('link', { name: /Colar Estrela/ })
    expect(card.textContent).toContain('99,90')
    expect(card.querySelector('s')?.textContent).toContain('129,90')
  })

  it('com o backend fora do ar renderiza a secao vazia, sem lancar', async () => {
    api.listPublicCatalogFeatured.mockRejectedValue(new Error('ECONNREFUSED'))
    api.getPublicSiteSettings.mockRejectedValue(new Error('ECONNREFUSED'))
    const { default: HomePage } = await import('./[locale]/page')

    renderIntl(await HomePage({ params }))

    const section = screen
      .getByRole('heading', { name: 'Destaques do catálogo' })
      .closest('section') as HTMLElement
    expect(within(section).getByTestId('featured-skeleton')).toBeTruthy()
    expect(within(section).getByText(/aparecem aqui/)).toBeTruthy()
    // Sem WhatsApp e com o Instagram de brand.ts.
    expect(screen.queryByRole('link', { name: 'Falar no WhatsApp' })).toBeNull()
    expect(
      screen
        .getAllByRole('link', { name: 'Seguir no Instagram' })[0]
        .getAttribute('href')
    ).toContain('instagram.com/preciosastt_semijoias')
  })

  it('resposta nao-200 tambem vira secao vazia', async () => {
    api.listPublicCatalogFeatured.mockResolvedValue({ status: 500, data: {} })
    api.getPublicSiteSettings.mockResolvedValue({ status: 500, data: {} })
    const { default: HomePage } = await import('./[locale]/page')

    renderIntl(await HomePage({ params }))
    expect(screen.getByTestId('featured-skeleton')).toBeTruthy()
  })

  it('CTA de revendedora usa a URL configurada do painel', async () => {
    vi.stubEnv(
      'NEXT_PUBLIC_ADMIN_SIGNUP_URL',
      'https://painel.exemplo.com/cadastro'
    )
    api.listPublicCatalogFeatured.mockResolvedValue({ status: 200, data: [] })
    api.getPublicSiteSettings.mockResolvedValue(settingsOk)
    const { default: HomePage } = await import('./[locale]/page')

    renderIntl(await HomePage({ params }))
    expect(
      screen
        .getByRole('link', { name: 'Quero ser revendedora' })
        .getAttribute('href')
    ).toBe('https://painel.exemplo.com/cadastro')
    vi.unstubAllEnvs()
  })

  it('CTA de revendedora cai na pagina informativa por padrao', async () => {
    vi.stubEnv('NEXT_PUBLIC_ADMIN_SIGNUP_URL', '')
    api.listPublicCatalogFeatured.mockResolvedValue({ status: 200, data: [] })
    api.getPublicSiteSettings.mockResolvedValue(settingsOk)
    const { default: HomePage } = await import('./[locale]/page')

    renderIntl(await HomePage({ params }))
    expect(
      screen
        .getByRole('link', { name: 'Quero ser revendedora' })
        .getAttribute('href')
    ).toBe('/seja-revendedora')
    vi.unstubAllEnvs()
  })
})

describe('metadados das paginas legais (rascunho, H4)', () => {
  it.each([
    ['politica-de-privacidade', 'Política de privacidade'],
    ['termos', 'Termos de uso']
  ])('%s marca rascunho no titulo e sai dos buscadores', async (rota, nome) => {
    const { generateMetadata } = await pagina(rota)
    const meta = await generateMetadata({ params })
    expect(meta.title).toContain(nome)
    expect(String(meta.title).toLowerCase()).toContain('rascunho')
    expect(String(meta.description).toLowerCase()).toContain('rascunho')
    expect(meta.robots).toMatchObject({ index: false })
  })

  it.each(['politica-de-privacidade', 'termos'])(
    '%s mostra a faixa de rascunho visivel',
    async (rota) => {
      const { default: Page } = await pagina(rota)
      renderIntl(await Page({ params }))
      const note = screen.getByRole('note')
      expect(note.textContent).toContain('Rascunho')
      expect(note.textContent).toContain('advogado')
    }
  )
})

describe('paginas institucionais', () => {
  beforeEach(() => {
    api.getPublicSiteSettings.mockResolvedValue(settingsOk)
  })

  it.each([
    ['sobre', 'Sobre a marca'],
    ['contato', 'Contato'],
    ['seja-revendedora', 'Seja revendedora']
  ])('%s tem h1 e metadados proprios', async (rota, h1) => {
    const mod = await pagina(rota)
    const meta = await mod.generateMetadata({ params })
    expect(meta.title).toBeTruthy()
    expect(meta.description).toBeTruthy()
    renderIntl(await mod.default({ params }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(h1)
  })

  it('contato nao tem formulario e leva ao WhatsApp com mensagem', async () => {
    const { default: Page } = await import('./[locale]/contato/page')
    const { container } = renderIntl(await Page({ params }))
    expect(container.querySelector('form')).toBeNull()
    const link = screen.getByRole('link', { name: 'Chamar no WhatsApp' })
    expect(link.getAttribute('href')).toMatch(
      /^https:\/\/wa\.me\/5511999998888\?text=/
    )
  })

  it('contato marca o Instagram como só do site geral', async () => {
    const { default: Page } = await import('./[locale]/contato/page')
    renderIntl(await Page({ params: Promise.resolve({ locale: 'pt-BR' }) }))
    expect(
      screen
        .getByRole('link', { name: 'Abrir o Instagram' })
        .closest('[data-general-only]')
    ).not.toBeNull()
  })

  it('contato no link: texto neutro no lugar de "escolha o canal"', async () => {
    const { default: Page } = await import('./[locale]/contato/page')
    renderIntl(await Page({ params }))
    expect(
      screen.getByText('Fale com quem te enviou').closest('[data-link-only]')
    ).not.toBeNull()
    expect(
      screen.getByText(/Escolha o canal/).closest('[data-general-only]')
    ).not.toBeNull()
  })

  it('sobre: o WhatsApp do texto é só do site geral', async () => {
    const { default: Page } = await import('./[locale]/sobre/page')
    const { container } = renderIntl(await Page({ params }))
    // numa cópia: o React não desmonta nós removidos à mão
    const inLink = container.cloneNode(true) as HTMLElement
    for (const node of inLink.querySelectorAll('[data-general-only]')) {
      node.remove()
    }
    expect(inLink.textContent).toContain('Conversa tranquila, sem pressão.')
    expect(inLink.textContent).not.toMatch(/whatsapp/i)
  })

  it('contato avisa quando o WhatsApp esta indisponivel', async () => {
    api.getPublicSiteSettings.mockRejectedValue(new Error('fora do ar'))
    const { default: Page } = await import('./[locale]/contato/page')
    renderIntl(await Page({ params }))
    expect(
      screen.queryByRole('link', { name: 'Chamar no WhatsApp' })
    ).toBeNull()
    expect(screen.getByText(/indisponível/)).toBeTruthy()
  })

  it('seja-revendedora nao linka para si mesma sem URL do painel', async () => {
    vi.stubEnv('NEXT_PUBLIC_ADMIN_SIGNUP_URL', '')
    const { default: Page } = await import('./[locale]/seja-revendedora/page')
    renderIntl(await Page({ params }))
    expect(
      screen.queryByRole('link', { name: 'Fazer meu cadastro' })
    ).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Tirar dúvidas no WhatsApp' })
    ).toBeTruthy()
    vi.unstubAllEnvs()
  })
})

describe('PLACEHOLDERS.md', () => {
  it('lista toda chave de content/placeholders.ts e o WhatsApp provisorio', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const md = readFileSync(join(process.cwd(), 'PLACEHOLDERS.md'), 'utf8')
    for (const key of placeholderKeys()) {
      expect(md, `PLACEHOLDERS.md sem a chave ${key}`).toContain(`\`${key}\``)
    }
    expect(md).toContain('5500000000000')
    expect(md).toContain('NEXT_PUBLIC_ADMIN_SIGNUP_URL')
  })
})
