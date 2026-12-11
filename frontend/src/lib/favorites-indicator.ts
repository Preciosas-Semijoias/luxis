import type { FavoritesSummaryDto } from '@/api/model'

/**
 * Indicador de favoritos do admin: só números agregados (logadas, anônimas e
 * total), nunca nomes nem listas. Sem o campo (perfil sem acesso ou API
 * antiga) conta como zero.
 */
export const NO_FAVORITES: FavoritesSummaryDto = {
  logged: 0,
  anonymous: 0,
  total: 0
}

export type WithFavorites = { favorites?: FavoritesSummaryDto }

export function favoritesOf(source?: WithFavorites): FavoritesSummaryDto {
  return source?.favorites ?? NO_FAVORITES
}

/** A API só manda o campo ao admin: sem nenhum item com ele, as telas escondem o indicador. */
export function hasFavoritesData(items: WithFavorites[]): boolean {
  return items.some((item) => item.favorites !== undefined)
}

/** Mais favoritadas primeiro (por total, depois por nome); quem tem 0 não entra. */
export function topFavorited<T extends WithFavorites & { name: string }>(
  items: T[],
  limit = 5
): T[] {
  return items
    .filter((item) => favoritesOf(item).total > 0)
    .sort(
      (a, b) =>
        favoritesOf(b).total - favoritesOf(a).total ||
        a.name.localeCompare(b.name)
    )
    .slice(0, limit)
}

/** Modelo mais favoritado de uma categoria (null se ninguém favoritou nenhum). */
export function mostFavoritedModel<
  T extends WithFavorites & { categoryId: string; name: { value: string } }
>(models: T[], categoryId: string): T | null {
  let best: T | null = null
  for (const model of models) {
    if (model.categoryId !== categoryId) continue
    const total = favoritesOf(model).total
    if (total === 0) continue
    const bestTotal = best ? favoritesOf(best).total : 0
    if (
      !best ||
      total > bestTotal ||
      (total === bestTotal &&
        model.name.value.localeCompare(best.name.value) < 0)
    ) {
      best = model
    }
  }
  return best
}
