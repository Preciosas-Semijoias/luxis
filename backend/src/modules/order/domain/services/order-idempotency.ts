import { createHash } from 'crypto'

/**
 * Chave do carrinho para a idempotência: md5 hex de "id:qtd" (ou "id:qtd:promoção"
 * quando a linha tem promoção) ordenado e juntado por "|". Um item de quantidade 1
 * sem promoção dá md5("id:1"), o mesmo valor que a migração grava nos pedidos
 * antigos; trocar a promoção troca a chave. Cupom informado e regras aplicadas
 * entram no fim do texto (cupom normalizado; ids ordenados); sem os dois a chave
 * é exatamente a de antes. Pedido pelo link de uma revendedora acrescenta a
 * dona, para não se confundir com o mesmo carrinho no catálogo geral.
 */
export function orderItemsKey(
  lines: {
    productModelId: string
    quantity: number
    promotionId?: string | null
  }[],
  rules: {
    couponCode?: string | null
    ruleIds?: string[]
    catalogResellerId?: string | null
  } = {}
): string {
  const text = lines
    .map((l) =>
      l.promotionId
        ? `${l.productModelId}:${l.quantity}:${l.promotionId}`
        : `${l.productModelId}:${l.quantity}`
    )
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .join('|')
  const coupon = rules.couponCode?.trim().toUpperCase()
  const ruleIds = [...(rules.ruleIds ?? [])].sort()
  const suffix =
    (coupon ? `#c:${coupon}` : '') +
    (ruleIds.length > 0 ? `#r:${ruleIds.join(',')}` : '') +
    (rules.catalogResellerId ? `#l:${rules.catalogResellerId}` : '')
  return createHash('md5')
    .update(text + suffix)
    .digest('hex')
}
