import { runAsJob } from '@/shared/infra/audit/audit-context'
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit
} from '@nestjs/common'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'
import { AppConfigService } from '@/shared/config/app-config.service'

/** Pedido NEW sem andamento há mais que isto vira EXPIRED. */
export const ORDER_EXPIRE_AFTER_DAYS = 14
/** Pedidos são apagados após este prazo (ADR-4b; consta na política de privacidade). */
export const ORDER_RETENTION_MONTHS = 24
const FIRST_RUN_DELAY_MS = 60_000
const DAY_MS = 86_400_000

/**
 * Rotina diária de retenção: expira pedidos NEW com mais de 14 dias e APAGA os
 * com mais de 24 meses. Mesmo desenho da rotina de contas não confirmadas
 * (`setInterval` no `onModuleInit`, primeira execução 1 min depois de subir),
 * ligada por `LEAD_RETENTION_ENABLED` (padrão: só em produção). O log só tem
 * contagens.
 */
@Injectable()
export class OrderRetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderRetentionService.name)
  private first?: NodeJS.Timeout
  private daily?: NodeJS.Timeout

  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    private readonly config: AppConfigService
  ) {}

  onModuleInit() {
    if (!this.config.isOrderRetentionEnabled()) return
    const tick = () => void this.safeRun()
    this.first = setTimeout(() => {
      tick()
      this.daily = setInterval(tick, DAY_MS)
      this.daily.unref()
    }, FIRST_RUN_DELAY_MS)
    this.first.unref()
  }

  onModuleDestroy() {
    if (this.first) clearTimeout(this.first)
    if (this.daily) clearInterval(this.daily)
  }

  async runOnce(
    now: Date = new Date()
  ): Promise<{ expired: number; deleted: number }> {
    const expireBefore = new Date(
      now.getTime() - ORDER_EXPIRE_AFTER_DAYS * DAY_MS
    )
    const deleteBefore = new Date(now)
    deleteBefore.setMonth(deleteBefore.getMonth() - ORDER_RETENTION_MONTHS)

    // apaga primeiro: o que já passou de 24 meses não precisa nem expirar
    const deleted = await this.orders.deleteOlderThan(deleteBefore)
    const expired = await this.orders.expireStale(expireBefore, now)
    this.logger.log(
      `Retenção de orders: ${expired} expirados, ${deleted} apagados`
    )
    return { expired, deleted }
  }

  private async safeRun() {
    try {
      await runAsJob('order-retention', () => this.runOnce())
    } catch {
      // Nunca derruba o processo nem registra detalhes
      this.logger.warn('Retenção de pedidos falhou')
    }
  }
}
