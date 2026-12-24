import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { AuditContext, auditContext } from '@/shared/infra/audit/audit-context'
import type { ClientIpService } from '@/shared/infra/http/client-ip.service'

type Tracked = FastifyRequest & { audit?: AuditContext }

/** Um contexto por requisição. Registrar antes de o app montar as rotas. */
export function registerAuditHook(
  app: FastifyInstance,
  clientIp: Pick<ClientIpService, 'resolve'>
): void {
  app.addHook('onRequest', (request: Tracked, reply, done) => {
    const requestId = randomUUID()
    reply.header('x-request-id', requestId)
    request.audit = {
      actorType: 'ANONYMOUS',
      ip: clientIp.resolve(request),
      requestId,
      action: `${request.method} ${request.routeOptions.url ?? ''}`.trim()
    }
    auditContext.run(request.audit, done)
  })
  // A leitura do corpo sai do contexto: retoma antes de guards e handlers.
  app.addHook('preValidation', (request: Tracked, _reply, done) => {
    if (!request.audit) return done()
    auditContext.run(request.audit, done)
  })
}
