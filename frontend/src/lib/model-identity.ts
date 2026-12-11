// Espelho de backend/src/modules/product-model/domain/model-identity-key.ts:
// mesma tabela de acentos, para o front reconhecer o "mesmo modelo" como o servidor.
const ACCENT_FROM = 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ'
const ACCENT_TO = 'aaaaaaeeeeiiiiooooouuuucnyy'

export function modelIdentityKey(name: string): string {
  let out = ''
  for (const ch of name.toLowerCase()) {
    const i = ACCENT_FROM.indexOf(ch)
    out += i >= 0 ? ACCENT_TO[i] : ch
  }
  return out.replace(/\s+/g, ' ').trim()
}
