import type { NextRequest } from 'next/server'

// Saltos de proxy confiáveis à frente do site (CDN/balanceador): o IP do
// cliente é o `n`-ésimo contado do fim do X-Forwarded-For (o começo da lista é
// forjável). Padrão 1.
function trustedHops() {
  const raw = process.env.TRUST_PROXY_HOPS
  return raw && /^\d+$/.test(raw) && Number(raw) > 0 ? Number(raw) : 1
}

// IP real do cliente, para os limites de taxa (os do backend só valem com
// SITE_PROXY_SECRET configurado: sem o segredo ele ignora o cabeçalho).
export function clientIp(request: NextRequest): string | null {
  const forwarded = request.headers.get('x-forwarded-for')
  if (!forwarded) return null
  const parts = forwarded
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  const ip = parts[parts.length - trustedHops()]
  // Formato simples de IPv4/IPv6; o backend valida de novo.
  return ip && /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : null
}
