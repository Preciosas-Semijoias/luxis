import { createHash, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'

/** IP real de quem usa o site ou o painel, enviado pelo servidor deles (proxy). */
export const CLIENT_IP_HEADER = 'x-preciosas-client-ip'
/** Segredo compartilhado entre os servidores do site e do painel e o backend. */
export const PROXY_SECRET_HEADER = 'x-preciosas-proxy-secret'

/**
 * Saltos de proxy confiáveis (Caddy) para o `trustProxy` do Fastify.
 * Padrão: 1 em produção, 0 nos demais ambientes. Valor inválido cai no padrão.
 */
export function resolveTrustProxyHops(
  env: Record<string, string | undefined>
): number {
  const raw = env.TRUST_PROXY_HOPS?.trim()
  if (raw !== undefined && /^\d+$/.test(raw)) return Number(raw)
  return env.NODE_ENV === 'production' ? 1 : 0
}

/** Comparação em tempo constante (compara os hashes, de tamanho fixo). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}

const first = (value: unknown): string | undefined => {
  const v = Array.isArray(value) ? value[0] : value
  return typeof v === 'string' ? v.trim() : undefined
}

export interface RequestLike {
  ip?: string
  headers?: Record<string, unknown>
}

/**
 * Busca feita pelo servidor do próprio site (renderização): o segredo confere e
 * não há IP de visitante. Os proxies do site e do painel só enviam o segredo
 * acompanhado do IP, então quem vem de fora não se passa por ela.
 */
export function isServerRender(
  request: RequestLike & { method?: string },
  proxySecret?: string
): boolean {
  const sent = first(request.headers?.[PROXY_SECRET_HEADER])
  return (
    !!proxySecret &&
    !!sent &&
    request.method === 'GET' &&
    request.headers?.[CLIENT_IP_HEADER] === undefined &&
    safeEqual(sent, proxySecret)
  )
}

/**
 * Único ponto que decide o IP do cliente para os limites de taxa. Usa
 * `x-preciosas-client-ip` só quando `x-preciosas-proxy-secret` confere com o segredo
 * configurado (comparação em tempo constante) e o valor é um IP válido; em
 * qualquer outro caso ignora o cabeçalho e usa `request.ip` (que já respeita
 * `trustProxy`). Sem segredo configurado, o recurso fica desligado.
 */
export function resolveClientIp(
  request: RequestLike,
  proxySecret?: string
): string {
  if (proxySecret) {
    const sent = first(request.headers?.[PROXY_SECRET_HEADER])
    const ip = first(request.headers?.[CLIENT_IP_HEADER])
    if (sent && ip && isIP(ip) !== 0 && safeEqual(sent, proxySecret)) {
      return ip
    }
  }
  return String(request.ip)
}
