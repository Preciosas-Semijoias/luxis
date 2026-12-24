// Escopo da visita: quem entrou por /r/<código> continua vendo o catálogo da
// revendedora até fechar a aba. Lógica pura (sem React).
export const CATALOG_SCOPE_KEY = 'preciosas-catalog-scope:v1' // sessionStorage

const CODE = '[abcdefghjkmnpqrstuvwxyz23456789]{12}'
const CODE_RE = new RegExp(`^${CODE}$`)
const PATH_RE = new RegExp(`^(?:/pt-BR)?/r/(${CODE})(?:/|$)`)
const LINK_PATH_RE = /^(?:\/pt-BR)?\/r(?:\/|$)/

export const isCatalogCode = (value: string | null): value is string =>
  value !== null && CODE_RE.test(value)

export const codeFromPath = (pathname: string): string | null =>
  PATH_RE.exec(pathname)?.[1] ?? null

// `/r` ou algo sob ele sem código válido é um link quebrado, não o site geral.
export const isLinkPath = (pathname: string): boolean =>
  LINK_PATH_RE.test(pathname)

// Endereço equivalente dentro do link; o que não é catálogo nem carrinho fica.
export function scopedHref(code: string | null, href: string): string {
  if (!code) return href
  const cut = href.search(/[?#]/)
  const path = cut < 0 ? href : href.slice(0, cut)
  const rest = cut < 0 ? '' : href.slice(cut)
  const base = `/r/${code}`

  if (path === '/' || path === '/catalogo') return base + rest
  if (path === '/carrinho') return `${base}/carrinho${rest}`
  const slug = /^\/catalogo\/([^/]+)$/.exec(path)?.[1]
  // Uma peça com slug `carrinho` cairia na rota do carrinho do link.
  if (slug && slug !== 'carrinho') return `${base}/${slug}${rest}`
  return href
}

// Roda no <head>, antes da pintura: o que é só do site geral não chega a
// aparecer no link. O CatalogScopeProvider mantém o atributo depois disso.
export const CATALOG_SCOPE_SCRIPT = `try{var c=${LINK_PATH_RE}.test(location.pathname)||/${CODE_RE.source}/.test(sessionStorage.getItem('${CATALOG_SCOPE_KEY}')||'');if(c)document.documentElement.setAttribute('data-catalog-scope','')}catch(e){}`
