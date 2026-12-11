/** Centavos inteiros: preço e quantidade pequenos, sem erro de ponto flutuante. */
const toCents = (price: string): number => Math.round(Number(price) * 100)
const fromCents = (cents: number): string => (cents / 100).toFixed(2)

export interface ConfirmationLine {
  itemId: string
  name: string
  quantity: number
  orderUnitPrice: string
  currentUnitPrice: string
  changed: boolean
  /** A promoção do item esgotou: a venda sai pelo preço base atual. */
  limitExhausted: boolean
  /** Desconto das regras gravado no pedido nesta linha. */
  orderDiscount: string
  /** Desconto das regras recalculado para a confirmação. */
  discount: string
}

export interface ConfirmationItem {
  id: string
  /** Chave de `current` (preço atual por modelo); sem ela vale o próprio `id`. */
  productModelId?: string
  name: string
  quantity: number
  unitPrice: string
  /**
   * Item de promoção: `KEPT` = o preço do pedido segue valendo, limitado ao
   * preço atual do modelo (limite cabe, sem limite ou vencida por tempo); `EXHAUSTED` = limite esgotado,
   * vale o preço base atual. Ausente = item sem promoção.
   */
  promotionState?: 'KEPT' | 'EXHAUSTED'
  /** Desconto das regras gravado no pedido (2 casas); ausente = "0.00". */
  orderDiscount?: string
  /** Desconto recalculado (centavos); ausente = igual ao do pedido. */
  discountCents?: number
}

/**
 * Compara o preço gravado no pedido com o preço atual do modelo, por item.
 * `current` vem por modelo (o chamador monta); modelo sem preço atual mantém o
 * do pedido. Pedido migrado (anterior aos itens) nunca marca mudança: sempre
 * se vende pelo preço atual, sem aviso de diferença.
 */
export function diffConfirmation(
  items: ConfirmationItem[],
  current: Map<string, string>,
  migrated: boolean
): ConfirmationLine[] {
  return items.map((item) => {
    const atual = current.get(item.productModelId ?? item.id)
    // KEPT: o preço do pedido, nunca acima do preço atual do modelo
    const now =
      item.promotionState === 'KEPT'
        ? atual !== undefined && toCents(atual) < toCents(item.unitPrice)
          ? atual
          : item.unitPrice
        : (atual ?? item.unitPrice)
    return {
      itemId: item.id,
      name: item.name,
      quantity: item.quantity,
      orderUnitPrice: item.unitPrice,
      currentUnitPrice: now,
      changed: !migrated && toCents(now) !== toCents(item.unitPrice),
      limitExhausted: item.promotionState === 'EXHAUSTED',
      orderDiscount: item.orderDiscount ?? '0.00',
      discount:
        item.discountCents !== undefined
          ? fromCents(item.discountCents)
          : (item.orderDiscount ?? '0.00')
    }
  })
}

/**
 * Totais (quantidade × preço − desconto das regras) com o preço do pedido e
 * com o atual. `changed` também marca desconto recalculado diferente.
 */
export function summarizeConfirmation(lines: ConfirmationLine[]): {
  orderTotal: string
  currentTotal: string
  changed: boolean
} {
  let order = 0
  let now = 0
  for (const l of lines) {
    order += toCents(l.orderUnitPrice) * l.quantity - toCents(l.orderDiscount)
    now += toCents(l.currentUnitPrice) * l.quantity - toCents(l.discount)
  }
  return {
    orderTotal: fromCents(order),
    currentTotal: fromCents(now),
    changed: lines.some(
      (l) => l.changed || toCents(l.discount) !== toCents(l.orderDiscount)
    )
  }
}
