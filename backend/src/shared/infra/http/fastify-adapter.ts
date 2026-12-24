import { FastifyAdapter } from '@nestjs/platform-fastify'
import { resolveTrustProxyHops } from '@/shared/infra/http/client-ip'

/** Adapter do bootstrap (os testes usam o mesmo). Ver TRUST_PROXY_HOPS em docs/OPERATIONS.md. */
export function createFastifyAdapter(
  env: Record<string, string | undefined> = process.env
): FastifyAdapter {
  const hops = resolveTrustProxyHops(env)
  // Função, nunca número (o Fastify trata número como "não confiar") nem `true`
  // (quem chama direto forjaria o X-Forwarded-For).
  const trustProxy =
    hops > 0 ? (_address: string, hop: number) => hop < hops : false
  // O Fastify aceita função, mas o tipo do Nest não a declara.
  return new FastifyAdapter({ trustProxy: trustProxy as unknown as boolean })
}
