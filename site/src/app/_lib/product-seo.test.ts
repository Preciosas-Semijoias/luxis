import { describe, expect, it } from 'vitest'
import type { PublicCatalogItemDto } from '@/api/model'
import {
  buildProductJsonLd,
  buildProductWhatsappMessage,
  serializeJsonLd
} from './product-seo'

const item: PublicCatalogItemDto = {
  slug: 'colar-estrela',
  name: 'Colar Estrela',
  description: 'Banhado a ouro.',
  price: '89.90',
  category: { id: 'c1', name: 'Colares' },
  images: [
    {
      url: 'https://cdn.example.test/demo/a.jpg',
      alt: 'Colar',
      focusX: 50,
      focusY: 50
    },
    {
      url: 'https://cdn.example.test/demo/b.jpg',
      alt: 'Colar 2',
      focusX: 50,
      focusY: 50
    }
  ],
  available: true,
  featured: false,
  promotion: null
}

describe('buildProductJsonLd', () => {
  it('monta o Product com oferta em BRL', () => {
    const ld = buildProductJsonLd(
      item,
      'https://s.com.br/catalogo/colar-estrela'
    )
    expect(ld).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Colar Estrela',
      description: 'Banhado a ouro.',
      image: [
        'https://cdn.example.test/demo/a.jpg',
        'https://cdn.example.test/demo/b.jpg'
      ],
      offers: {
        '@type': 'Offer',
        price: '89.90',
        priceCurrency: 'BRL',
        availability: 'https://schema.org/InStock',
        url: 'https://s.com.br/catalogo/colar-estrela'
      }
    })
  })
  it('com promoção vigente publica o preço promocional e priceValidUntil', () => {
    const now = Date.parse('2026-12-06T12:00:00Z')
    const promotion = {
      price: '59.90',
      endsAt: '2026-12-10T00:00:00.000Z',
      remaining: 4
    }
    const ld = buildProductJsonLd(
      { ...item, promotion },
      'https://s.com.br/catalogo/colar-estrela',
      now
    ) as { offers: Record<string, unknown> }
    expect(ld.offers.price).toBe('59.90')
    expect(ld.offers.priceValidUntil).toBe('2026-12-10T00:00:00.000Z')
    // vencida ou esgotada: volta ao preço base, sem priceValidUntil
    for (const p of [
      { ...promotion, endsAt: '2026-12-06T12:00:00.000Z' },
      { ...promotion, remaining: 0 }
    ]) {
      const off = (
        buildProductJsonLd(
          { ...item, promotion: p },
          'https://s.com.br/catalogo/colar-estrela',
          now
        ) as { offers: Record<string, unknown> }
      ).offers
      expect(off.price).toBe('89.90')
      expect(off).not.toHaveProperty('priceValidUntil')
    }
  })
  it('omite descricao e imagem quando ausentes', () => {
    const ld = buildProductJsonLd(
      { ...item, description: null, images: [] },
      'https://s.com.br/x'
    )
    expect(ld).not.toHaveProperty('description')
    expect(ld).not.toHaveProperty('image')
  })
})

describe('serializeJsonLd', () => {
  it('escapa </script> e separadores de linha', () => {
    const name = '</script><script>alert(1)</script> '
    const out = serializeJsonLd({ name })
    expect(out).not.toContain('</script>')
    expect(out).not.toContain('<')
    expect(out).not.toContain(' ')
    expect(JSON.parse(out).name).toBe(name)
  })
})

describe('buildProductWhatsappMessage', () => {
  it('traz o nome da peca e o link da pagina', () => {
    const msg = buildProductWhatsappMessage('Colar Estrela', 'https://s.com/p')
    expect(msg).toContain('Colar Estrela')
    expect(msg).toContain('https://s.com/p')
  })
})
