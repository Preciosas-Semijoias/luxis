import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from './route'

const fetchMock = vi.fn()

function ctx(...path: string[]) {
  return { params: Promise.resolve({ path }) }
}

const ok = () =>
  new Response('{}', {
    status: 200,
    headers: { 'content-type': 'application/json' }
  })

const sentHeaders = () =>
  (fetchMock.mock.calls[0][1] as { headers: Record<string, string> }).headers

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => ok())
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('proxy /api/backend: IP do cliente', () => {
  const call = (headers: Record<string, string>) =>
    GET(
      new NextRequest('http://site.test/api/backend/public/v1/catalog', {
        headers
      }),
      ctx('public', 'v1', 'catalog')
    )

  it('com SITE_PROXY_SECRET envia o IP real (o último do X-Forwarded-For) e o segredo', async () => {
    vi.stubEnv('SITE_PROXY_SECRET', 'segredo-sintetico-do-proxy')
    await call({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' })
    expect(sentHeaders()['x-preciosas-client-ip']).toBe('203.0.113.7')
    expect(sentHeaders()['x-preciosas-proxy-secret']).toBe(
      'segredo-sintetico-do-proxy'
    )
  })

  it('o começo do X-Forwarded-For (forjável) não vale com 1 salto', async () => {
    vi.stubEnv('SITE_PROXY_SECRET', 'segredo-sintetico-do-proxy')
    await call({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8, 203.0.113.7' })
    expect(sentHeaders()['x-preciosas-client-ip']).toBe('203.0.113.7')
  })

  it('TRUST_PROXY_HOPS=2 pega o penúltimo', async () => {
    vi.stubEnv('SITE_PROXY_SECRET', 'segredo-sintetico-do-proxy')
    vi.stubEnv('TRUST_PROXY_HOPS', '2')
    await call({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7, 10.0.0.1' })
    expect(sentHeaders()['x-preciosas-client-ip']).toBe('203.0.113.7')
  })

  it('sem SITE_PROXY_SECRET nada é enviado (recurso desligado)', async () => {
    await call({ 'x-forwarded-for': '203.0.113.7' })
    expect(sentHeaders()['x-preciosas-client-ip']).toBeUndefined()
    expect(sentHeaders()['x-preciosas-proxy-secret']).toBeUndefined()
  })

  it('cabeçalhos do navegador com esses nomes nunca atravessam', async () => {
    await call({
      'x-preciosas-client-ip': '6.6.6.6',
      'x-preciosas-proxy-secret': 'forjado'
    })
    expect(sentHeaders()['x-preciosas-client-ip']).toBeUndefined()
    expect(sentHeaders()['x-preciosas-proxy-secret']).toBeUndefined()

    vi.stubEnv('SITE_PROXY_SECRET', 'segredo-sintetico-do-proxy')
    await call({
      'x-preciosas-client-ip': '6.6.6.6',
      'x-preciosas-proxy-secret': 'forjado'
    })
    // sem X-Forwarded-For não há IP confiável: nada é enviado
    const second = (
      fetchMock.mock.calls[1][1] as { headers: Record<string, string> }
    ).headers
    expect(second['x-preciosas-client-ip']).toBeUndefined()
    expect(second['x-preciosas-proxy-secret']).toBeUndefined()
  })

  it('IP malformado no X-Forwarded-For não é repassado', async () => {
    vi.stubEnv('SITE_PROXY_SECRET', 'segredo-sintetico-do-proxy')
    await call({ 'x-forwarded-for': '1.1.1.1, <script>' })
    expect(sentHeaders()['x-preciosas-client-ip']).toBeUndefined()
  })
})

describe('proxy /api/backend: tamanho do corpo', () => {
  const post = (body: string, headers: Record<string, string> = {}) =>
    POST(
      new NextRequest('http://site.test/api/backend/public/v1/auth/login', {
        method: 'POST',
        body,
        headers: { 'content-type': 'application/json', ...headers }
      }),
      ctx('public', 'v1', 'auth', 'login')
    )

  it('corpo acima de 64 KB responde 413 sem chamar o backend', async () => {
    const res = await post(JSON.stringify({ x: 'a'.repeat(70 * 1024) }))
    expect(res.status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('Content-Length declarado acima do limite também dá 413', async () => {
    const res = await post('{}', { 'content-length': String(1024 * 1024) })
    expect(res.status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('corpo pequeno passa', async () => {
    const res = await post(JSON.stringify({ email: 'a@b.com' }))
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
