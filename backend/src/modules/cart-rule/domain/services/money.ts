/** "240.00" -> 24000. Só aceita até duas casas; qualquer outra coisa é erro (sem float). */
export function toCents(value: string): number {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!m) throw new RangeError(`valor monetário inválido: "${value}"`)
  return Number(m[1]) * 100 + Number(`${m[2] ?? ''}00`.slice(0, 2))
}

export function assertCents(n: number, what: string): void {
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(`${what} deve ser inteiro >= 0 (centavos): ${n}`)
}
