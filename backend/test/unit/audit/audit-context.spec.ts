import { CallHandler, ExecutionContext } from '@nestjs/common'
import fastify from 'fastify'
import { of } from 'rxjs'
import { AuditActorInterceptor } from '@/shared/infra/audit/audit-actor.interceptor'
import { auditContext, runAsJob } from '@/shared/infra/audit/audit-context'
import { registerAuditHook } from '@/shared/infra/audit/audit-request.hook'

const clientIp = { resolve: () => '203.0.113.9' } as never

describe('contexto de auditoria', () => {
  it('contextos concorrentes não se misturam', async () => {
    const read = (actorId: string, ms: number) =>
      auditContext.run({ actorType: 'USER', actorId }, async () => {
        await new Promise((r) => setTimeout(r, ms))
        return auditContext.current()?.actorId
      })
    expect(await Promise.all([read('a', 20), read('b', 5)])).toEqual(['a', 'b'])
  })

  it('o hook usa o IP do ClientIpService, a rota com parâmetro e devolve x-request-id', async () => {
    const app = fastify()
    registerAuditHook(app, clientIp)
    app.post('/things/:id', async () => auditContext.current())

    // POST com corpo: a leitura do corpo não pode perder o contexto
    const res = await app.inject({
      method: 'POST',
      url: '/things/42?q=x',
      payload: { a: 1 }
    })

    const id = res.headers['x-request-id'] as string
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(res.json()).toEqual({
      actorType: 'ANONYMOUS',
      ip: '203.0.113.9',
      requestId: id,
      action: 'POST /things/:id'
    })
    await app.close()
  })

  const intercept = (request: unknown) => {
    const context = {
      switchToHttp: () => ({ getRequest: () => request })
    } as unknown as ExecutionContext
    return auditContext.run({ actorType: 'ANONYMOUS' }, () => {
      new AuditActorInterceptor().intercept(context, {
        handle: () => of(null)
      } as CallHandler)
      return auditContext.current()
    })
  }

  it('identifica a pessoa da equipe', () => {
    expect(
      intercept({ user: { id: 'u1', name: 'Ana Lima', role: 'ADMIN' } })
    ).toEqual({
      actorType: 'USER',
      actorId: 'u1',
      actorName: 'Ana Lima',
      actorRole: 'ADMIN'
    })
  })

  it('o interceptor de cliente não guarda nome nem e-mail', () => {
    expect(intercept({ customer: { sub: 'c1', email: 'x@y.com' } })).toEqual({
      actorType: 'CUSTOMER',
      actorId: 'c1'
    })
  })

  it('job roda como SYSTEM com o próprio nome', async () => {
    const ctx = await runAsJob('limpeza', async () => auditContext.current())
    expect(ctx).toMatchObject({ actorType: 'SYSTEM', action: 'job:limpeza' })
    expect(ctx?.requestId).toBeDefined()
  })
})
