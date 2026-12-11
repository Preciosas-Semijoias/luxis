/** Tamanho máximo do texto da busca de pedidos. */
export const ORDER_SEARCH_MAX_LENGTH = 80

/** Ordenações aceitas na página da administração. */
export const ORDER_SORTS = ['createdAt', 'status'] as const
export type OrderSort = (typeof ORDER_SORTS)[number]

/**
 * Prepara o texto da busca para um `ILIKE ... ESCAPE '\'`: apara, escapa
 * `\`, `%` e `_` (viram literais) e envolve em `%...%`. Texto vazio = sem filtro.
 * O valor SEMPRE vai como parâmetro ($n), nunca concatenado no SQL.
 */
export function toLikePattern(search: string | undefined): string | null {
  const trimmed = (search ?? '').trim().slice(0, ORDER_SEARCH_MAX_LENGTH)
  if (!trimmed) return null
  return `%${trimmed.replace(/[\\%_]/g, '\\$&')}%`
}
