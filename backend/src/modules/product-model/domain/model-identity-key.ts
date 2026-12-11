// Tabela de acentos usada também pela migração (translate do Postgres), para a chave
// calculada em TypeScript e a calculada em SQL serem idênticas.
export const ACCENT_FROM = 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ'
export const ACCENT_TO = 'aaaaaaeeeeiiiiooooouuuucnyy'

export function modelIdentityKey(name: string): string {
  let out = ''
  for (const ch of name.toLowerCase()) {
    const i = ACCENT_FROM.indexOf(ch)
    out += i >= 0 ? ACCENT_TO[i] : ch
  }
  return out.replace(/\s+/g, ' ').trim()
}
