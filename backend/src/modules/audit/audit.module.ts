import { forwardRef, Module } from '@nestjs/common'
import { AppModule } from '@/app.module'
import { AuditRetentionService } from '@/modules/audit/application/services/audit-retention.service'
import { ListAuditLogUseCase } from '@/modules/audit/application/use-cases/list-audit-log.use-case'
import { AuditController } from '@/modules/audit/presentation/audit.controller'
import { CaslAbilityFactory } from '@/shared/infra/auth/casl/casl-ability.factory'

/** Consulta e retenção do histórico de ações. */
@Module({
  imports: [forwardRef(() => AppModule)],
  controllers: [AuditController],
  providers: [
    ListAuditLogUseCase,
    AuditRetentionService,
    { provide: 'CaslAbilityFactory', useClass: CaslAbilityFactory }
  ]
})
export class AuditModule {}
