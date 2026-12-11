import type { PublicCatalogItemDto } from '@/api/model'
import { isPromotionLive } from '@/lib/promotion'

// Mensagem pronta do botao "Comprar pelo WhatsApp" (a Fase 2 troca pelo fluxo de pedido).
export const buildProductWhatsappMessage = (name: string, pageUrl: string) =>
  `Olá! Tenho interesse na peça "${name}". Pode me ajudar? ${pageUrl}`

// Dados estruturados schema.org/Product da pagina da peca.
export function buildProductJsonLd(
  item: PublicCatalogItemDto,
  pageUrl: string,
  now: number = Date.now()
): Record<string, unknown> {
  // preço que a página mostra: com promoção vigente, o promocional até o fim dela
  const promotion = isPromotionLive(item.promotion, now) ? item.promotion : null
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: item.name,
    ...(item.images.length > 0 && { image: item.images.map((i) => i.url) }),
    ...(item.description && { description: item.description }),
    offers: {
      '@type': 'Offer',
      url: pageUrl,
      price: promotion ? promotion.price : item.price,
      ...(promotion && { priceValidUntil: promotion.endsAt }),
      priceCurrency: 'BRL',
      availability: item.available
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock'
    }
  }
}

// Serializa para dentro de <script type="application/ld+json">: `<` vira <
// (nao fecha a tag) e U+2028/2029 viram escapes.
export const serializeJsonLd = (data: unknown): string =>
  JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(new RegExp('\\u2028', 'g'), '\\u2028')
    .replace(new RegExp('\\u2029', 'g'), '\\u2029')
