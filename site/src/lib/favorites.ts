// Favoritos do navegador: lógica pura (sem React). Guarda só slugs (mais
// recentes primeiro, máximo 100) e um `visitorId` aleatório sem dado pessoal.
export const FAVORITES_KEY = 'preciosas.favorites'
export const VISITOR_KEY = 'preciosas.visitorId'
export const FAVORITES_MAX = 100

export function parseFavorites(raw: string | null): string[] {
  if (!raw) return []
  try {
    const data: unknown = JSON.parse(raw)
    if (!Array.isArray(data)) return []
    const seen = new Set<string>()
    for (const entry of data) {
      if (typeof entry === 'string' && entry !== '') seen.add(entry)
    }
    return [...seen].slice(0, FAVORITES_MAX)
  } catch {
    return []
  }
}

export function removeSlug(slugs: string[], slug: string): string[] {
  return slugs.filter((s) => s !== slug)
}

// Slug renomeado no catálogo: troca o antigo pelo novo na mesma posição, sem
// duplicar se o novo já estiver na lista (vale o primeiro) e respeitando o teto.
export function applyRenames(
  slugs: string[],
  renamed: Record<string, string>
): string[] {
  if (!slugs.some((s) => s in renamed)) return slugs
  const seen = new Set<string>()
  for (const s of slugs) seen.add(renamed[s] ?? s)
  return [...seen].slice(0, FAVORITES_MAX)
}

export function toggleSlug(slugs: string[], slug: string): string[] {
  if (slugs.includes(slug)) return removeSlug(slugs, slug)
  // Cheio: recusa o novo (mesma regra do servidor), nunca descarta o mais antigo.
  if (slugs.length >= FAVORITES_MAX) return slugs
  return [slug, ...slugs]
}

export function readLocalFavorites(): string[] {
  try {
    return parseFavorites(window.localStorage.getItem(FAVORITES_KEY))
  } catch {
    return []
  }
}

export function writeLocalFavorites(slugs: string[]) {
  try {
    if (slugs.length === 0) window.localStorage.removeItem(FAVORITES_KEY)
    else window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(slugs))
  } catch {
    // Armazenamento bloqueado ou cheio: segue só em memória nesta aba.
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function readVisitorId(): string | null {
  try {
    const id = window.localStorage.getItem(VISITOR_KEY)
    return id && UUID.test(id) ? id : null
  } catch {
    return null
  }
}

// Cria o identificador no primeiro favorito. Sem localStorage devolve null
// (o aviso anônimo simplesmente não acontece).
export function ensureVisitorId(): string | null {
  const current = readVisitorId()
  if (current) return current
  try {
    const id = window.crypto.randomUUID()
    window.localStorage.setItem(VISITOR_KEY, id)
    return id
  } catch {
    return null
  }
}
