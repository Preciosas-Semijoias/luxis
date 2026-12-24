import { runAsJob } from '@/shared/infra/audit/audit-context'
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit
} from '@nestjs/common'
import { AppConfigService } from '@/shared/config/app-config.service'
import { FavoriteTypeOrmRepository } from '@/shared/infra/persistence/typeorm/favorite/favorite.typeorm.repository'

const FIRST_RUN_DELAY_MS = 120_000
const DAY_MS = 86_400_000

/**
 * Retenção: apaga favoritos anônimos sem atividade há mais de 12 meses. Mesmo
 * padrão das outras rotinas (`setInterval` no `onModuleInit`, sem
 * `@nestjs/schedule`); ligada por `FAVORITES_PURGE_ENABLED` (padrão: só em
 * produção). O log só tem a contagem.
 */
@Injectable()
export class PurgeStaleAnonymousFavoritesService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PurgeStaleAnonymousFavoritesService.name)
  private first?: NodeJS.Timeout
  private daily?: NodeJS.Timeout

  constructor(
    private readonly repository: FavoriteTypeOrmRepository,
    private readonly config: AppConfigService
  ) {}

  onModuleInit() {
    if (!this.config.isFavoritesPurgeEnabled()) return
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
    const deleted = await this.repository.purgeStaleAnonymous()
    this.logger.log(
      `Favoritos anônimos sem uso há 12 meses: ${deleted} removidos`
    )
    return { deleted }
  }

  private async safeRun() {
    try {
      await runAsJob('anonymous-favorites-purge', () => this.runOnce())
    } catch {
      this.logger.warn('Limpeza de favoritos anônimos falhou')
    }
  }
}
