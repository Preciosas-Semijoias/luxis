import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { AuthRateLimiter } from '@/modules/customer-auth/application/services/auth-rate-limiter'
import { AppConfigService } from '@/shared/config/app-config.service'

/**
 * Limites DIÁRIOS por cliente (conta do Cognito), independentes do IP:
 * - `orders`: pedidos de contato criados por dia (`LEADS_PER_CUSTOMER_PER_DAY`, padrão 20);
 * - `cep-change`: PATCH /me que envia CEP (`CEP_CHANGES_PER_CUSTOMER_PER_DAY`, padrão 5),
 *   para não arrastar o ponto da cliente pelo mapa e descobrir onde ficam as revendedoras.
 */
export type CustomerDailyScope = 'orders' | 'cep-change'

const KEY = 'customerDailyLimit'
export const CustomerDailyLimit = (scope: CustomerDailyScope) =>
  SetMetadata(KEY, scope)

const DAY_MS = 24 * 60 * 60 * 1000

/** Roda depois do `CustomerAuthGuard` (precisa de `request.customer`). Resposta 429 genérica. */
@Injectable()
export class CustomerDailyLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: AuthRateLimiter,
    private readonly config: AppConfigService
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const scope = this.reflector.get<CustomerDailyScope | undefined>(
      KEY,
      context.getHandler()
    )
    if (!scope) return true
    const request = context.switchToHttp().getRequest()
    const sub: unknown = request.customer?.sub
    if (typeof sub !== 'string' || sub.length === 0) return true

    // Só a troca de CEP conta: os demais PATCH /me passam livres.
    if (scope === 'cep-change' && request.body?.cep === undefined) return true

    const limit =
      scope === 'orders'
        ? this.config.getOrdersPerCustomerPerDay()
        : this.config.getCepChangesPerCustomerPerDay()
    const result = this.limiter.consume(
      this.limiter.key(`daily:${scope}`, undefined, sub),
      limit,
      DAY_MS
    )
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
    return true
  }
}
