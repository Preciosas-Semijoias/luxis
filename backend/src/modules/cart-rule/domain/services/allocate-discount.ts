import { assertCents } from '@/modules/cart-rule/domain/services/money'

/**
 * Rateia `discountCents` entre linhas, proporcional ao valor de cada uma.
 * O resto de centavos vai para a linha de maior valor (empate: menor índice);
 * se ela não comporta, transborda para a próxima maior. Nenhuma linha recebe
 * mais que o próprio valor; desconto acima da soma é limitado à soma.
 * A soma do resultado é exatamente min(desconto, soma das linhas).
 */
export function allocateDiscount(
  lineTotalsCents: number[],
  discountCents: number
): number[] {
  lineTotalsCents.forEach((t) => assertCents(t, 'valor da linha'))
  assertCents(discountCents, 'desconto')

  const total = lineTotalsCents.reduce((s, t) => s + t, 0)
  const target = Math.min(discountCents, total)
  if (target === 0) return lineTotalsCents.map(() => 0)

  const bigTotal = BigInt(total)
  const bigTarget = BigInt(target)
  const shares = lineTotalsCents.map((t) =>
    Number((BigInt(t) * bigTarget) / bigTotal)
  )
  let remainder = target - shares.reduce((s, c) => s + c, 0)

  const order = lineTotalsCents
    .map((t, i) => ({ t, i }))
    .sort((a, b) => b.t - a.t || a.i - b.i)
  for (const { t, i } of order) {
    if (remainder === 0) break
    const give = Math.min(remainder, t - shares[i])
    shares[i] += give
    remainder -= give
  }
  return shares
}

/** Divide o desconto de uma linha pelas unidades; o resto vai uma a uma para as primeiras. */
export function splitAcrossUnits(
  lineDiscountCents: number,
  quantity: number
): number[] {
  assertCents(lineDiscountCents, 'desconto da linha')
  if (!Number.isSafeInteger(quantity) || quantity < 1)
    throw new RangeError(`quantidade inválida: ${quantity}`)
  const base = Math.floor(lineDiscountCents / quantity)
  const extra = lineDiscountCents - base * quantity
  return Array.from({ length: quantity }, (_, k) => base + (k < extra ? 1 : 0))
}
