// Regras puras da promoção na vitrine. O servidor decide o preço final ao criar
// o pedido; aqui só se espelha a divisão para mostrar um total informativo.
import type { PublicCatalogPromotionDto } from '@/api/model'

// Quantas unidades saem pelo preço promocional e quantas pelo normal.
// `remaining` null = sem limite (tudo promocional); 0 = tudo normal.
export function splitLines(
  quantity: number,
  remaining: number | null
): { promo: number; regular: number } {
  const total = Math.max(0, Math.floor(quantity))
  if (remaining === null) return { promo: total, regular: 0 }
  const promo = Math.min(total, Math.max(0, Math.floor(remaining)))
  return { promo, regular: total - promo }
}

// A promoção só vale na vitrine se ainda há unidades (ou não há limite) e o
// prazo não passou. `now` null = ainda não sabemos a hora do navegador
// (servidor/primeira pintura): confia no que veio da API.
export function isPromotionLive(
  promotion: PublicCatalogPromotionDto | null | undefined,
  now: number | null = null
): promotion is PublicCatalogPromotionDto {
  if (!promotion) return false
  if (promotion.remaining !== null && promotion.remaining <= 0) return false
  if (now !== null && Date.parse(promotion.endsAt) <= now) return false
  return true
}

export type PricedLines = {
  promo: { quantity: number; unit: string } | null
  regular: { quantity: number; unit: string } | null
  total: number
}

// Linhas de preço de uma peça no carrinho/gaveta, no mesmo formato do servidor.
export function priceLines(
  basePrice: string,
  promotion: PublicCatalogPromotionDto | null | undefined,
  quantity: number,
  now: number | null = null
): PricedLines {
  const base = Number(basePrice)
  if (!isPromotionLive(promotion, now)) {
    return {
      promo: null,
      regular: { quantity, unit: basePrice },
      total: base * quantity
    }
  }
  const { promo, regular } = splitLines(quantity, promotion.remaining)
  return {
    promo: promo > 0 ? { quantity: promo, unit: promotion.price } : null,
    regular: regular > 0 ? { quantity: regular, unit: basePrice } : null,
    total: Number(promotion.price) * promo + base * regular
  }
}
