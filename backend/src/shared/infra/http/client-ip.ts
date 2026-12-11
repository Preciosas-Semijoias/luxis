import { createHash, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'

/** IP real do cliente do site, enviado pelo servidor do site (proxy). */
export const CLIENT_IP_HEADER = 'x-preciosas-client-ip'
/** Segredo compartilhado entre o servidor do site e o backend. */
export const PROXY_SECRET_HEADER = 'x-preciosas-proxy-secret'

/**
 * Saltos de proxy confiáveis (ALB etc.) para o `trustProxy` do Fastify.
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
