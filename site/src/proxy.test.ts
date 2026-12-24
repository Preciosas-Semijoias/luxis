import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next-intl/middleware', () => ({
  default: () => () => new Response(null, { status: 200 })
}))

const load = async () => (await import('./proxy')).default

const request = (path: string, forwarded = '203.0.113.7') =>
  new NextRequest(`http://site.test${path}`, {
    headers: forwarded ? { 'x-forwarded-for': forwarded } : {}
  })

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubEnv('TRUST_PROXY_HOPS', '')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('limite por visitante nas buscas do catálogo', () => {
  it.each([
    '/catalogo?q=x',
    '/catalogo/anel.ouro',
    '/pt-BR/catalogo/anel',
    '/r/abcdefgh2345',
    '/r/abcdefgh2345/anel.ouro',
    '/pt-BR/r/abcdefgh2345?q=x'
  ])(
    '%s: 429 depois de 300 em um minuto, e libera no minuto seguinte',
    async (path) => {
      const proxy = await load()
      for (let i = 0; i < 300; i++) {
        expect(proxy(request(path)).status).toBe(200)
      }

      const barred = proxy(request(path))
      expect(barred.status).toBe(429)
      expect(barred.headers.get('retry-after')).toBe('60')
      // o começo do X-Forwarded-For é forjável: conta o último salto
      expect(proxy(request(path, '6.6.6.6, 203.0.113.7')).status).toBe(429)
      expect(proxy(request(path, '203.0.113.8')).status).toBe(200)

      vi.advanceTimersByTime(60_000)
      expect(proxy(request(path)).status).toBe(200)
    }
  )

  it('não conta as demais páginas nem quem chega sem IP', async () => {
    const proxy = await load()
    for (let i = 0; i < 301; i++) {
      expect(proxy(request('/contato')).status).toBe(200)
      expect(proxy(request('/catalogo', '')).status).toBe(200)
    }
  })

  it('o matcher alcança a peça cujo endereço tem ponto', async () => {
    const { config } = await import('./proxy')
    expect(config.matcher).toEqual(
      expect.arrayContaining([
        '/catalogo/:path*',
        '/pt-BR/catalogo/:path*',
        '/r/:path*',
        '/pt-BR/r/:path*'
      ])
    )
  })
})
