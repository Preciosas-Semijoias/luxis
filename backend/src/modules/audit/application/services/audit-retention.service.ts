import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit
} from '@nestjs/common'
import { DataSource } from 'typeorm'
import { runAsJob } from '@/shared/infra/audit/audit-context'

const DAY_MS = 24 * 60 * 60 * 1000
const FIRST_RUN_DELAY_MS = 60_000

/**
 * Apaga o histórico com mais de 12 meses. A aplicação não tem DELETE na tabela:
 * o único caminho é a função do banco, que só remove o que venceu.
 */
@Injectable()
export class AuditRetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuditRetentionService.name)
  private first?: NodeJS.Timeout
  private daily?: NodeJS.Timeout

  constructor(private readonly dataSource: DataSource) {}

  onModuleInit() {
    if (this.dataSource.options.type !== 'postgres') return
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
    const [{ deleted }] = await this.dataSource.query(
      'SELECT preciosas_purge_audit_log() AS deleted'
    )
    return { deleted }
  }

  private async safeRun() {
    try {
      await runAsJob('audit-retention', () => this.runOnce())
    } catch {
      this.logger.warn('Limpeza do histórico falhou')
    }
  }
}
