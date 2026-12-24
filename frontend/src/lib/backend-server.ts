// Só para as rotas de servidor do painel (app/api/**): lê o SITE_PROXY_SECRET,
// que nunca pode chegar a um componente de cliente.
import type { NextRequest } from 'next/server'

// Lido a cada requisição: o BACKEND_URL do contêiner vence a URL pública, que o
// build embute na imagem.
export function backendUrl() {
  return (
    process.env.BACKEND_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:3000'
  ).replace(/\/+$/, '')
}

// Saltos de proxy confiáveis à frente do painel (o Caddy): o IP do cliente é o
// `n`-ésimo contado do fim do X-Forwarded-For (o começo da lista é forjável).
function trustedHops() {
  const raw = process.env.TRUST_PROXY_HOPS
  return raw && /^\d+$/.test(raw) && Number(raw) > 0 ? Number(raw) : 1
}

function clientIp(request: NextRequest): string | null {
  const parts = (request.headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  const ip = parts[parts.length - trustedHops()]
  // Formato simples de IPv4/IPv6; o backend valida de novo.
  return ip && /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : null
}

// Informa ao backend o IP real de quem usa o painel, para os limites de taxa
// valerem por cliente (sem o segredo o backend ignora). Os cabeçalhos x-preciosas-*
// do navegador nunca são repassados: as rotas montam os seus do zero.
export function clientIpHeaders(request: NextRequest): Record<string, string> {
  const secret = process.env.SITE_PROXY_SECRET
  const ip = secret ? clientIp(request) : null
  return secret && ip
    ? { 'x-preciosas-proxy-secret': secret, 'x-preciosas-client-ip': ip }
    : {}
}
