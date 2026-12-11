/**
 * Normaliza um CEP: aceita `12345-678` e `12345678` (espaços nas pontas são
 * ignorados) e devolve os 8 dígitos. Qualquer outra forma devolve null.
 */
export function normalizeCep(value: string): string | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{5})-?(\d{3})$/.exec(value.trim())
  return match ? `${match[1]}${match[2]}` : null
}

/** `01310100` -> `01310-100`. */
export function formatCep(cep8: string): string {
  return `${cep8.slice(0, 5)}-${cep8.slice(5)}`
}
