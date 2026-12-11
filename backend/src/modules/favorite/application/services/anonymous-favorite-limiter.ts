import { Injectable, Optional } from '@nestjs/common'
import {
  AuthRateLimiter,
  RateLimitResult
} from '@/modules/customer-auth/application/services/auth-rate-limiter'

/** Máximo de avisos anônimos por IP por dia (além do `@Throttle` por minuto). */
export const ANON_FAVORITES_PER_IP_PER_DAY = 300
const DAY_MS = 86_400_000

/**
 * Chave de agrupamento do IP: IPv4 inalterado; IPv6 pelo prefixo /64 (uma
 * assinante recebe uma /64 inteira e giraria endereços para fugir do teto).
 * IPv4 mapeado em IPv6 (`::ffff:a.b.c.d`) conta como o IPv4.
 */
export function ipBucket(ip: string): string {
  const raw = ip.split('%')[0].trim().toLowerCase()
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(raw)
  if (mapped) return mapped[1]
  if (!raw.includes(':')) return ip
  const [head, tail] = raw.split('::')
  const h = head ? head.split(':') : []
  const t = tail === undefined ? [] : tail ? tail.split(':') : []
  const groups =
    tail === undefined
      ? h
      : [
          ...h,
          ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'),
          ...t
        ]
  if (groups.length < 4) return ip
  return `${groups
    .slice(0, 4)
    .map((g) => g.padStart(4, '0'))
    .join(':')}::/64`
}

/**
 * Teto diário por IP para o contador anônimo não ser inflado à mão trocando
 * `visitorId` (cada UUID novo ganharia mais 100 vagas). Só em memória: a chave
 * é um hash com sal do processo, o IP nunca é gravado nem aparece em log.
 * Usa uma instância PRÓPRIA do `AuthRateLimiter` (não a compartilhada do
 * login): sob varredura de IPs o `makeRoom` desta não expulsa baldes de login.
 */
@Injectable()
export class AnonymousFavoriteLimiter {
  private readonly limiter: AuthRateLimiter

  // `@Optional`: o Nest não injeta o número (só os testes passam um teto menor).
  constructor(@Optional() maxKeys?: number) {
    this.limiter = new AuthRateLimiter(maxKeys)
  }

  consume(ip: string): RateLimitResult {
    return this.limiter.consume(
      this.limiter.key('anon-favorite-day', ipBucket(ip), undefined),
      ANON_FAVORITES_PER_IP_PER_DAY,
      DAY_MS
    )
  }
}
