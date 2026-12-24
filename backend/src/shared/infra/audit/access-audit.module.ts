import { Global, Module } from '@nestjs/common'
import { AccessAuditService } from '@/shared/infra/audit/access-audit.service'

@Global()
@Module({
  providers: [AccessAuditService],
  exports: [AccessAuditService]
})
export class AccessAuditModule {}
