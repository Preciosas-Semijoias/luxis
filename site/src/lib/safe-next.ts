// Parâmetro `?next=` seguro: só aceita caminho relativo interno (anti open
// redirect). Qualquer outra coisa cai no `fallback`.
//
// Regras: começa com "/" e não com "//" nem "/\"; sem barra invertida, sem
// caracteres de controle e sem ":" antes da primeira "/" (esquemas); também
// confere a forma decodificada (%2f%2f, %5c, %0d%0a); nunca aponta para o proxy.
const CONTROL = /[\u0000-\u001f\u007f]/

function isUnsafe(value: string): boolean {
  return (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    CONTROL.test(value) ||
    (value.indexOf(':') !== -1 && value.indexOf(':') < value.indexOf('/'))
  )
}

export function safeNext(
  raw: string | null | undefined,
  fallback = '/conta'
): string {
  if (typeof raw !== 'string' || raw === '') return fallback
  if (isUnsafe(raw)) return fallback

  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return fallback
  }
  if (isUnsafe(decoded)) return fallback

  // Nunca volta para o proxy da API.
  const path = decoded.split(/[?#]/)[0]
  if (path === '/api' || path.startsWith('/api/')) return fallback

  return raw
}
