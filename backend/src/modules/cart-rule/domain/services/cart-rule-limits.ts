/**
 * Limite por cliente que de fato vale. Regra de primeira compra só se consome
 * uma vez por cliente, mesmo sem `per_customer_uses`: dois pedidos abertos da
 * mesma cliente cotam como "primeira compra", mas só o primeiro a confirmar
 * leva o desconto.
 */
export function effectivePerCustomerUses(rule: {
  perCustomerUses: number | null
  firstPurchaseOnly: boolean
}): number | null {
  return rule.firstPurchaseOnly ? 1 : rule.perCustomerUses
}
