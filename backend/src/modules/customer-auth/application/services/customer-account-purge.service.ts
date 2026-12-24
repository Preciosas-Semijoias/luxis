import { runAsJob } from '@/shared/infra/audit/audit-context'
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit
} from '@nestjs/common'
import { AppConfigService } from '@/shared/config/app-config.service'
import { COGNITO_PORT, CognitoPort } from '@/shared/infra/cognito/cognito.port'

/** Contas não confirmadas há mais que isto são removidas (ADR-4). */
export const PURGE_AFTER_DAYS = 7
/** Máximo de contas por execução (o resto fica para o dia seguinte). */
export const PURGE_BATCH_LIMIT = 100
const FIRST_RUN_DELAY_MS = 60_000
const DAY_MS = 86_400_000

/**
 * Rotina de retenção: apaga contas de cliente não confirmadas há > 7 dias.
 * Sem `@nestjs/schedule` no projeto: `setInterval` iniciado no `onModuleInit`,
 * uma execução por dia (a primeira 1 min depois de subir). Ligada por
 * `CUSTOMER_PURGE_ENABLED` (padrão: só em produção). O log só tem contagens.
 */
@Injectable()
export class CustomerAccountPurgeService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(CustomerAccountPurgeService.name)
  private first?: NodeJS.Timeout
  private daily?: NodeJS.Timeout

  constructor(
    @Inject(COGNITO_PORT) private readonly cognito: CognitoPort,
    private readonly config: AppConfigService
  ) {}

  onModuleInit() {
    if (!this.config.isCustomerPurgeEnabled()) return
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

  async runOnce(): Promise<{ deleted: number }> {
    const stale = await this.cognito.listUnconfirmedUsersOlderThan(
      PURGE_AFTER_DAYS,
      PURGE_BATCH_LIMIT
    )
    let deleted = 0
    let failed = 0
    for (const user of stale) {
      try {
        await this.cognito.adminDeleteUser(user.sub)
        deleted += 1
      } catch {
        failed += 1
      }
    }
    this.logger.log(
      `Remoção de contas não confirmadas: ${deleted} removidas, ${failed} falhas`
    )
    return { deleted }
  }

  private async safeRun() {
    try {
      await runAsJob('customer-account-purge', () => this.runOnce())
    } catch {
      // Nunca derruba o processo nem registra detalhes (podem ter e-mail).
      this.logger.warn('Remoção de contas não confirmadas falhou')
    }
  }
}
