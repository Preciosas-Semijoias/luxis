import { BadRequestException } from '@nestjs/common'
import {
  MAX_ORDER_ITEM_QUANTITY,
  MAX_ORDER_ITEMS
} from '@/modules/order/application/dtos/order.dto'

/**
 * Soma slugs repetidos ANTES dos limites (20 itens distintos, 1..20 por item):
 * repetir o mesmo item não fura a quantidade máxima. Vale para o checkout e
 * para a cotação pública. A ordem é a do primeiro aparecimento de cada slug.
 */
export function sumCartItems(
  items: { slug: string; quantity: number }[]
): Map<string, number> {
  const wanted = new Map<string, number>()
  for (const it of items) {
    if (
      !Number.isInteger(it.quantity) ||
      it.quantity < 1 ||
      it.quantity > MAX_ORDER_ITEM_QUANTITY
    ) {
      throw new BadRequestException('Quantidade inválida')
    }
    wanted.set(it.slug, (wanted.get(it.slug) ?? 0) + it.quantity)
  }
  if (wanted.size < 1 || wanted.size > MAX_ORDER_ITEMS) {
    throw new BadRequestException('Carrinho inválido')
  }
  for (const qty of wanted.values()) {
    if (qty > MAX_ORDER_ITEM_QUANTITY) {
      throw new BadRequestException('Quantidade inválida')
    }
  }
  return wanted
}
