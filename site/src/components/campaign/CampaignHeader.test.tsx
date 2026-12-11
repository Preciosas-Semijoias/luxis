// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { PublicCampaignDto } from '@/api/model'
import { renderIntl } from '@/components/test-utils'
import { CampaignHeader, safeCampaignImageUrl } from './CampaignHeader'

afterEach(cleanup)

const ID = '3f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b'
const ID2 = '4f2b8c1e-4a5d-4e6f-8a9b-0c1d2e3f4a5b'
const desktop = {
  url: `http://localhost:4010/campaigns/${ID}.webp`,
  focusX: 30,
  focusY: 70,
  height: 300
}
const mobile = {
  url: `http://localhost:4010/campaigns/${ID2}.webp`,
  focusX: 50,
  focusY: 20,
  height: 240
}

const base: PublicCampaignDto = {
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

const view = (c: Partial<PublicCampaignDto>) =>
  renderIntl(
    <CampaignHeader
      campaign={{ ...base, ...c }}
      fallbackTitle="Catálogo"
      fallbackLead="Escolha sua semijoia"
    />
  )

describe('safeCampaignImageUrl', () => {
  it('aceita só campaigns/<uuid>.<ext> em http(s)', () => {
    expect(safeCampaignImageUrl(desktop.url)).toBe(desktop.url)
    expect(
      safeCampaignImageUrl(`https://cdn.x.com/media/campaigns/${ID}.jpg`)
    ).toBe(`https://cdn.x.com/media/campaigns/${ID}.jpg`)
  })
  it('recusa o resto', () => {
    for (const bad of [
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      `https://x.com/product-models/${ID}.webp`,
      `https://x.com/campaigns/${ID}.svg`,
      `https://x.com/campaigns/../${ID}.webp`,
      `https://x.com/campaigns/abc.webp`,
      'not a url',
      ''
    ]) {
      expect(safeCampaignImageUrl(bad)).toBeNull()
    }
    expect(safeCampaignImageUrl(null)).toBeNull()
  })
})

describe('CampaignHeader', () => {
  it('TEXT: título, frase e h1 único', () => {
    view({})
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Natal brilhante' })
    ).toBeTruthy()
    expect(screen.getByText('Presentes que ficam')).toBeTruthy()
  })

  it('TEXT sem título/frase usa os do fallback', () => {
    view({ title: null, subtitle: null })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Catálogo' })
    ).toBeTruthy()
    expect(screen.getByText('Escolha sua semijoia')).toBeTruthy()
  })

  it('botão opcional leva ao catálogo da campanha', () => {
    view({ buttonLabel: 'Ver ofertas' })
    expect(
      screen.getByRole('link', { name: 'Ver ofertas' }).getAttribute('href')
    ).toBe('/catalogo?campanha=natal')
  })

  it('sem buttonLabel não há botão', () => {
    view({})
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('BANNER: <picture> com as duas imagens, nome acessível e sem texto do sistema', () => {
    const { container } = view({
      headerMode: 'BANNER',
      desktopImage: desktop,
      mobileImage: mobile
    })
    const picture = container.querySelector('picture')
    expect(picture).not.toBeNull()
    expect(picture?.querySelector('source')).not.toBeNull()
    expect(
      container.querySelector('[aria-label="Natal Preciosas"]')
    ).not.toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.queryByText('Presentes que ficam')).toBeNull()
    expect(screen.queryByText('Escolha sua semijoia')).toBeNull()
  })

  it('BANNER mostra a imagem inteira (sem recorte) na altura escolhida por aparelho', () => {
    const { container } = view({
      headerMode: 'BANNER',
      desktopImage: desktop,
      mobileImage: mobile
    })
    const img = container.querySelector('picture img') as HTMLElement
    expect(img.className).toContain('object-contain')
    expect(img.className).not.toContain('object-cover')
    const box = img.closest('[data-header-media]') as HTMLElement
    expect(box.style.getPropertyValue('--h-d')).toBe('300px')
    expect(box.style.getPropertyValue('--h-m')).toBe('240px')
    expect(box.className).toContain('h-[var(--h-m)]')
    expect(box.className).toContain('sm:h-[var(--h-d)]')
    // sem proporção fixa: a caixa não força 3:1 nem 4:5
    expect(box.className).not.toMatch(/aspect-/)
  })

  it('HERO também mostra a imagem inteira na altura escolhida', () => {
    const { container } = view({
      headerMode: 'HERO',
      heroSide: 'LEFT',
      desktopImage: desktop,
      mobileImage: mobile
    })
    const media = container.querySelector('[data-hero-media]') as HTMLElement
    expect(media.querySelector('img')?.className).toContain('object-contain')
    expect(media.style.getPropertyValue('--h-d')).toBe('300px')
    expect(media.style.getPropertyValue('--h-m')).toBe('240px')
    expect(media.className).not.toMatch(/aspect-/)
  })

  it('só uma imagem: a altura do aparelho sem imagem segue a da outra', () => {
    const { container } = view({ headerMode: 'BANNER', desktopImage: desktop })
    const box = container.querySelector('[data-header-media]') as HTMLElement
    expect(box.style.getPropertyValue('--h-d')).toBe('300px')
    expect(box.style.getPropertyValue('--h-m')).toBe('300px')
  })

  it('altura fora de 120–900 é limitada (dado adulterado)', () => {
    const { container } = view({
      headerMode: 'BANNER',
      desktopImage: { ...desktop, height: 99999 },
      mobileImage: { ...mobile, height: 3 }
    })
    const box = container.querySelector('[data-header-media]') as HTMLElement
    expect(box.style.getPropertyValue('--h-d')).toBe('900px')
    expect(box.style.getPropertyValue('--h-m')).toBe('120px')
  })

  it('BANNER com só uma imagem usa a mesma nos dois tamanhos', () => {
    const { container } = view({ headerMode: 'BANNER', desktopImage: desktop })
    expect(container.querySelector('picture img')).not.toBeNull()
  })

  it('BANNER sem imagem cai no modo texto', () => {
    const { container } = view({ headerMode: 'BANNER' })
    expect(container.querySelector('picture')).toBeNull()
    expect(screen.getByText('Presentes que ficam')).toBeTruthy()
  })

  it('imagem com URL fora de campaigns/ é ignorada (cai no texto)', () => {
    const { container } = view({
      headerMode: 'BANNER',
      desktopImage: { ...desktop, url: 'https://evil.com/x.png' }
    })
    expect(container.querySelector('picture')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
  })

  it.each([
    ['LEFT', false],
    ['RIGHT', true]
  ] as const)('HERO %s: imagem e texto, lado respeitado', (side, imageLast) => {
    const { container } = view({
      headerMode: 'HERO',
      heroSide: side,
      desktopImage: desktop,
      mobileImage: mobile
    })
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByText('Presentes que ficam')).toBeTruthy()
    const media = container.querySelector('[data-hero-media]')
    expect(media).not.toBeNull()
    expect(media?.className.includes('lg:order-last')).toBe(imageLast)
    expect(media?.querySelector('picture')).not.toBeNull()
  })

  it('HERO sem imagem cai no modo texto', () => {
    const { container } = view({ headerMode: 'HERO', heroSide: 'LEFT' })
    expect(container.querySelector('[data-hero-media]')).toBeNull()
    expect(screen.getByText('Presentes que ficam')).toBeTruthy()
  })
})
