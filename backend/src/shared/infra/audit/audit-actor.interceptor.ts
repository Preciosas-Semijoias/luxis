import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor
} from '@nestjs/common'
import type { Observable } from 'rxjs'
import { auditContext } from '@/shared/infra/audit/audit-context'

/** Os guards já identificaram a pessoa: completa o contexto da requisição. */
@Injectable()
export class AuditActorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const audit = auditContext.current()
    if (audit) {
      const { user, customer } = context.switchToHttp().getRequest()
      if (user?.id) {
        audit.actorType = 'USER'
        audit.actorId = user.id
        audit.actorName = user.name
        audit.actorRole = user.role
      } else if (customer?.sub) {
        // Cliente: só o id (o nome é resolvido na leitura do histórico).
        audit.actorType = 'CUSTOMER'
        audit.actorId = customer.sub
      }
    }
    return next.handle()
  }
}
