import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'
import { AuthRateLimiter } from '@/modules/customer-auth/application/services/auth-rate-limiter'

export interface AuthLimitRule {
  /** `email`: só o e-mail (protege a caixa de entrada da vítima); `ip-email`: IP + e-mail. */
  by: 'email' | 'ip-email'
  limit: number
  windowMs: number
}

export interface AuthRateLimitOptions {
  /** Nome do bucket (um por rota). */
  scope: string
  rules: AuthLimitRule[]
}

const KEY = 'customerAuthRateLimit'
export const AuthRateLimit = (options: AuthRateLimitOptions) =>
  SetMetadata(KEY, options)

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE

/**
 * Limite por e-mail (e por IP+e-mail) das rotas de auth da cliente, além do
 * `@Throttle` por IP. Roda ANTES da validação do corpo, e conta existindo ou
 * não a conta (o 429 não revela nada). O e-mail só entra na chave como hash.
 */
@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: AuthRateLimiter,
    private readonly clientIp: ClientIpService
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.get<AuthRateLimitOptions | undefined>(
      KEY,
      context.getHandler()
    )
    if (!options) return true
    const request = context.switchToHttp().getRequest()
    const email: unknown = request.body?.email
    if (typeof email !== 'string' || email.length === 0 || email.length > 320) {
      return true // o corpo inválido cai na validação (400) e no limite por IP
    }
    for (const rule of options.rules) {
      const key = this.limiter.key(
        `${options.scope}:${rule.by}`,
        rule.by === 'ip-email' ? this.clientIp.resolve(request) : undefined,
        email
      )
      const result = this.limiter.consume(key, rule.limit, rule.windowMs)
      if (!result.allowed) {
        context
          .switchToHttp()
          .getResponse()
          .header('Retry-After', String(result.retryAfterSec))
        throw new HttpException(
          'Muitas tentativas. Tente novamente mais tarde.',
          HttpStatus.TOO_MANY_REQUESTS
        )
      }
    }
    return true
  }
}
