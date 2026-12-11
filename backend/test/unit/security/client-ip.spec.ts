import { Reflector } from '@nestjs/core'
import {
  CLIENT_IP_HEADER,
  PROXY_SECRET_HEADER,
  resolveClientIp,
  resolveTrustProxyHops,
  safeEqual
} from '@/shared/infra/http/client-ip'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'
import { ClientIpThrottlerGuard } from '@/shared/infra/http/client-ip-throttler.guard'

const SECRET = 'segredo-sintetico-do-proxy'
const req = (headers: Record<string, unknown>, ip = '10.0.0.9') => ({
  ip,
  headers
})

describe('TRUST_PROXY_HOPS', () => {
  it('padrão: 1 em produção, 0 fora dela', () => {
    expect(resolveTrustProxyHops({ NODE_ENV: 'production' })).toBe(1)
    expect(resolveTrustProxyHops({ NODE_ENV: 'development' })).toBe(0)
    expect(resolveTrustProxyHops({ NODE_ENV: 'test' })).toBe(0)
    expect(resolveTrustProxyHops({})).toBe(0)
  })

  it('o valor explícito vence; lixo cai no padrão (nunca "true")', () => {
    expect(
      resolveTrustProxyHops({ NODE_ENV: 'production', TRUST_PROXY_HOPS: '2' })
    ).toBe(2)
    expect(
      resolveTrustProxyHops({ NODE_ENV: 'production', TRUST_PROXY_HOPS: '0' })
    ).toBe(0)
    expect(
      resolveTrustProxyHops({
        NODE_ENV: 'production',
        TRUST_PROXY_HOPS: 'true'
      })
    ).toBe(1)
  })
})

describe('resolveClientIp', () => {
  it('com o segredo certo usa o IP enviado pelo proxy do site', () => {
    expect(
      resolveClientIp(
        req({
          [PROXY_SECRET_HEADER]: SECRET,
          [CLIENT_IP_HEADER]: '203.0.113.7'
        }),
        SECRET
      )
    ).toBe('203.0.113.7')
  })

  it('segredo errado, ausente ou de outro tamanho: ignora o cabeçalho', () => {
    for (const sent of ['errado', '', `${SECRET}x`, undefined]) {
      expect(
        resolveClientIp(
          req({
            [PROXY_SECRET_HEADER]: sent,
            [CLIENT_IP_HEADER]: '203.0.113.7'
          }),
          SECRET
        )
      ).toBe('10.0.0.9')
    }
    expect(
      resolveClientIp(req({ [CLIENT_IP_HEADER]: '203.0.113.7' }), SECRET)
    ).toBe('10.0.0.9')
  })

  it('sem segredo configurado o recurso fica desligado (mesmo com cabeçalhos)', () => {
    const r = req({
      [PROXY_SECRET_HEADER]: SECRET,
      [CLIENT_IP_HEADER]: '203.0.113.7'
    })
    expect(resolveClientIp(r, undefined)).toBe('10.0.0.9')
    expect(resolveClientIp(r, '')).toBe('10.0.0.9')
  })

  it('valor que não é IP é ignorado (nada de chave arbitrária)', () => {
    for (const bad of ['abc', '1.2.3', '1.2.3.4, 5.6.7.8', '<script>']) {
      expect(
        resolveClientIp(
          req({ [PROXY_SECRET_HEADER]: SECRET, [CLIENT_IP_HEADER]: bad }),
          SECRET
        )
      ).toBe('10.0.0.9')
    }
    expect(
      resolveClientIp(
        req({
          [PROXY_SECRET_HEADER]: SECRET,
          [CLIENT_IP_HEADER]: '2001:db8::1'
        }),
        SECRET
      )
    ).toBe('2001:db8::1')
  })

  it('safeEqual compara em tempo constante e aceita tamanhos diferentes', () => {
    expect(safeEqual('a', 'a')).toBe(true)
    expect(safeEqual('a', 'ab')).toBe(false)
    expect(safeEqual('', 'a')).toBe(false)
  })
})

describe('ThrottlerGuard por IP real', () => {
  it('o tracker é o IP resolvido (segredo certo) ou request.ip (segredo errado)', async () => {
    const service = new ClientIpService({
      getSiteProxySecret: () => SECRET
    } as never)
    const guard = new ClientIpThrottlerGuard(
      { throttlers: [] } as never,
      {} as never,
      new Reflector(),
      service
    )
    const tracker = (r: object) => (guard as any).getTracker(r)
    expect(
      await tracker(
        req({
          [PROXY_SECRET_HEADER]: SECRET,
          [CLIENT_IP_HEADER]: '198.51.100.4'
        })
      )
    ).toBe('198.51.100.4')
    expect(
      await tracker(
        req({ [PROXY_SECRET_HEADER]: 'x', [CLIENT_IP_HEADER]: '198.51.100.4' })
      )
    ).toBe('10.0.0.9')
  })
})
