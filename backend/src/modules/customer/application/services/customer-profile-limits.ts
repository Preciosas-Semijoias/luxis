import { Injectable } from '@nestjs/common'
import {
  AuthRateLimiter,
  RateLimitResult
} from '@/modules/customer-auth/application/services/auth-rate-limiter'

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** Tentativas de CPF por conta e por hora. */
export const CPF_ATTEMPTS_PER_ACCOUNT = 5
/** Tentativas de CPF por IP e por hora (mais folgado: NAT compartilhado). */
export const CPF_ATTEMPTS_PER_IP = 20
/** Falhas de CPF (409: já vinculado/conflito) por conta e por hora. */
export const CPF_CONFLICTS_PER_ACCOUNT = 5
/** Falhas de CPF (409) por IP real e por dia. */
export const CPF_CONFLICTS_PER_IP = 20
/** Exportações de dados por conta e por hora. */
export const EXPORTS_PER_ACCOUNT = 3

/**
 * Limites em memória do perfil da cliente (mesmo limitador das rotas de auth,
 * escopos próprios). As chaves são derivadas por SHA-256 com sal do processo:
 * nem o `sub` nem o IP ficam em claro. Por processo (várias tarefas = limite
 * por tarefa; o 409 genérico continua sendo a defesa de fundo contra enumeração).
 */
@Injectable()
export class CustomerProfileLimits {
  constructor(private readonly limiter: AuthRateLimiter) {}

  /** Conta uma tentativa de enviar CPF (válido ou não). */
  cpfAttempt(sub: string, ip: string): RateLimitResult {
    const byAccount = this.limiter.consume(
      this.limiter.key('me-cpf:account', undefined, sub),
      CPF_ATTEMPTS_PER_ACCOUNT,
      HOUR
    )
    if (!byAccount.allowed) return byAccount
    return this.limiter.consume(
      this.limiter.key('me-cpf:ip', ip, undefined),
      CPF_ATTEMPTS_PER_IP,
      HOUR
    )
  }

  /**
   * Bloqueio por falhas de CPF (409). Só consulta: quem conta é
   * `recordCpfConflict`, chamado depois que o 409 aconteceu. Limita a
   * descoberta de CPF alheio por tentativa e erro (a 409 revela que o CPF existe).
   */
  cpfConflictBlocked(sub: string, ip: string): RateLimitResult {
    const byAccount = this.limiter.isBlocked(
      this.limiter.key('me-cpf-409:account', undefined, sub),
      CPF_CONFLICTS_PER_ACCOUNT
    )
    if (!byAccount.allowed) return byAccount
    return this.limiter.isBlocked(
      this.limiter.key('me-cpf-409:ip', ip, undefined),
      CPF_CONFLICTS_PER_IP
    )
  }

  /** Registra uma falha de CPF (409) para a conta (1 h) e para o IP (1 dia). */
  recordCpfConflict(sub: string, ip: string): void {
    this.limiter.consume(
      this.limiter.key('me-cpf-409:account', undefined, sub),
      CPF_CONFLICTS_PER_ACCOUNT,
      HOUR
    )
    this.limiter.consume(
      this.limiter.key('me-cpf-409:ip', ip, undefined),
      CPF_CONFLICTS_PER_IP,
      DAY
    )
  }

  /** Conta uma exportação de dados. */
  exportAttempt(sub: string): RateLimitResult {
    return this.limiter.consume(
      this.limiter.key('me-export:account', undefined, sub),
      EXPORTS_PER_ACCOUNT,
      HOUR
    )
  }
}
