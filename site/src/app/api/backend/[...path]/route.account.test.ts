// Contrato do proxy com as contas (2.9): cookies, Origin e cache.
// Os testes de escape de caminho ficam em route.test.ts.
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DELETE, GET, PATCH, POST } from './route'

const fetchMock = vi.fn()

function ctx(...path: string[]) {
  return { params: Promise.resolve({ path }) }
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function backendCookies(...cookies: string[]) {
  const headers = new Headers({ 'content-type': 'application/json' })
  for (const c of cookies) headers.append('set-cookie', c)
  return new Response('{}', { status: 200, headers })
}

function login() {
  return POST(
    new NextRequest('http://site.test/api/backend/public/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    }),
    ctx('public', 'v1', 'auth', 'login')
  )
}

describe('proxy /api/backend: cookies', () => {
  it('reescreve o Path do cookie de refresh e mantém o da sessão', async () => {
    fetchMock.mockResolvedValue(
      backendCookies(
        'preciosas_session=a; Path=/; HttpOnly; Secure; SameSite=Lax',
        'preciosas_refresh=b; Path=/public/v1/auth; HttpOnly; Secure; SameSite=Lax'
      )
    )

    const cookies = (await login()).headers.getSetCookie()

    expect(cookies[0]).toContain('Path=/;')
    expect(cookies[1]).toContain('Path=/api/backend/public/v1/auth;')
    expect(cookies[1]).not.toContain('Path=/public/v1/auth')
  })

  it('remove Domain e preserva HttpOnly, Secure, SameSite=Lax e Max-Age', async () => {
    fetchMock.mockResolvedValue(
      backendCookies(
        'preciosas_refresh=b; Domain=api.exemplo.com; Path=/public/v1/auth; Max-Age=60; HttpOnly; Secure; SameSite=Lax'
      )
    )

    const [cookie] = (await login()).headers.getSetCookie()

    expect(cookie).not.toMatch(/domain/i)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/Secure/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(cookie).toContain('Max-Age=60')
  })

  it('cookie de limpeza (Max-Age=0) também tem o Path reescrito', async () => {
    fetchMock.mockResolvedValue(
      backendCookies(
        'preciosas_refresh=; Path=/public/v1/auth; Max-Age=0; HttpOnly'
      )
    )

    const [cookie] = (await login()).headers.getSetCookie()

    expect(cookie).toContain('Path=/api/backend/public/v1/auth')
    expect(cookie).toContain('Max-Age=0')
  })
})

describe('proxy /api/backend: Origin e cabeçalhos', () => {
  it('repassa Cookie e o Origin real do navegador ao backend', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))

    await PATCH(
      new NextRequest('http://site.test/api/backend/public/v1/me', {
        method: 'PATCH',
        headers: {
          cookie: 'preciosas_session=a',
          origin: 'http://localhost:3002',
          'content-type': 'application/json'
        },
        body: '{"name":"Ana"}'
      }),
      ctx('public', 'v1', 'me')
    )

    const [, init] = fetchMock.mock.calls[0]
    expect(init.headers.cookie).toBe('preciosas_session=a')
    expect(init.headers.origin).toBe('http://localhost:3002')
  })

  it('não inventa Origin quando o navegador não envia', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))

    await DELETE(
      new NextRequest('http://site.test/api/backend/public/v1/me', {
        method: 'DELETE'
      }),
      ctx('public', 'v1', 'me')
    )

    const [, init] = fetchMock.mock.calls[0]
    expect(init.headers.origin).toBeUndefined()
  })

  it('não repassa cabeçalhos hop-by-hop da requisição nem da resposta', async () => {
    fetchMock.mockResolvedValue(
      new Response('{}', {
        status: 200,
        headers: {
          'content-type': 'application/json',
          connection: 'keep-alive',
          'keep-alive': 'timeout=5'
        }
      })
    )

    const res = await GET(
      new NextRequest('http://site.test/api/backend/public/v1/me', {
        headers: { connection: 'close', 'x-forwarded-for': '1.2.3.4' }
      }),
      ctx('public', 'v1', 'me')
    )

    const [, init] = fetchMock.mock.calls[0]
    expect(init.headers.connection).toBeUndefined()
    expect(init.headers['x-forwarded-for']).toBeUndefined()
    expect(res.headers.get('connection')).toBeNull()
    expect(res.headers.get('keep-alive')).toBeNull()
  })
})

describe('proxy /api/backend: cache', () => {
  it.each([
    [['auth', 'session']],
    [['me']],
    [['me', 'export']],
    [['orders']],
    [['orders', 'ABC123', 'wa-opened']]
  ])('respostas de %j não são cacheadas', async (segmentos) => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))

    const res = await GET(
      new NextRequest('http://site.test/api/backend/public/v1/x'),
      ctx('public', 'v1', ...segmentos)
    )

    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('cotação do carrinho não é cacheada e repassa o Cache-Control do backend', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{}', {
        status: 200,
        headers: { 'cache-control': 'private, no-store' }
      })
    )
    const res = await POST(
      new NextRequest('http://site.test/api/backend/public/v1/cart/quote', {
        method: 'POST',
        body: '{}'
      }),
      ctx('public', 'v1', 'cart', 'quote')
    )
    expect(res.headers.get('cache-control')).toBe('private, no-store')

    // backend sem o cabeçalho: o proxy força no-store
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 200 }))
    const bare = await POST(
      new NextRequest('http://site.test/api/backend/public/v1/cart/quote', {
        method: 'POST',
        body: '{}'
      }),
      ctx('public', 'v1', 'cart', 'quote')
    )
    expect(bare.headers.get('cache-control')).toBe('no-store')
  })

  it('o Cache-Control do backend não atravessa fora da cotação', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{}', {
        status: 200,
        headers: { 'cache-control': 'public, max-age=60' }
      })
    )
    const res = await GET(
      new NextRequest('http://site.test/api/backend/public/v1/catalog'),
      ctx('public', 'v1', 'catalog')
    )
    expect(res.headers.get('cache-control')).toBeNull()
  })

  it('não força no-store no catálogo público', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))

    const res = await GET(
      new NextRequest('http://site.test/api/backend/public/v1/catalog'),
      ctx('public', 'v1', 'catalog')
    )

    expect(res.headers.get('cache-control')).toBeNull()
  })

  it('no-store também vale para 204 e para erro de rede', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    const ok = await POST(
      new NextRequest('http://site.test/api/backend/public/v1/auth/logout', {
        method: 'POST'
      }),
      ctx('public', 'v1', 'auth', 'logout')
    )
    expect(ok.headers.get('cache-control')).toBe('no-store')

    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'))
    const fail = await GET(
      new NextRequest('http://site.test/api/backend/public/v1/me'),
      ctx('public', 'v1', 'me')
    )
    expect(fail.status).toBe(502)
    expect(fail.headers.get('cache-control')).toBe('no-store')
  })

  it('segue bloqueando escape de caminho em rotas de auth', async () => {
    const res = await POST(
      new NextRequest('http://site.test/api/backend/public/v1/auth/../../x', {
        method: 'POST'
      }),
      ctx('public', 'v1', 'auth', '..', '..', 'x')
    )

    expect(res.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('proxy: catálogo da revendedora', () => {
  it('não é cacheado', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('{}', {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
      )
    )
    const path = ['public', 'v1', 'reseller-catalogs', 'abcdefgh2345', 'items']
    const res = await GET(
      new NextRequest(`http://site.test/api/backend/${path.join('/')}/anel`),
      { params: Promise.resolve({ path: [...path, 'anel'] }) }
    )
    expect(res.headers.get('cache-control')).toBe('no-store')
    vi.unstubAllGlobals()
  })
})
