import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from './route'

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

describe('proxy /api/backend', () => {
  it('devolve 404 para caminho fora de public/v1/ sem chamar o backend', async () => {
    const res = await GET(
      new NextRequest('http://site.test/api/backend/auth/login'),
      ctx('auth', 'login')
    )

    expect(res.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('bloqueia tentativa de escapar com ..', async () => {
    const res = await GET(
      new NextRequest('http://site.test/api/backend/public/v1/../users'),
      ctx('public', 'v1', '..', 'users')
    )

    expect(res.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['barra dentro do segmento (%2F..%2F)', 'v1/../users'],
    ['barra invertida', 'v1\\..\\users'],
    ['percent no segmento', 'v1%2e%2e'],
    ['segmento vazio', '']
  ])('devolve 404 para segmento com %s', async (_nome, segmento) => {
    const res = await GET(
      new NextRequest('http://site.test/api/backend/public/x'),
      ctx('public', segmento)
    )

    expect(res.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('repassa GET com query e cookie', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    )

    const res = await GET(
      new NextRequest(
        'http://site.test/api/backend/public/v1/products?page=2',
        {
          headers: { cookie: 'site_sid=abc' }
        }
      ),
      ctx('public', 'v1', 'products')
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://localhost:3000/public/v1/products?page=2')
    expect(init.method).toBe('GET')
    expect(init.headers.cookie).toBe('site_sid=abc')
  })

  it('repassa o corpo e o content-type em POST', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    const res = await POST(
      new NextRequest('http://site.test/api/backend/public/v1/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"a":1}'
      }),
      ctx('public', 'v1', 'orders')
    )

    expect(res.status).toBe(204)
    const [, init] = fetchMock.mock.calls[0]
    expect(init.body).toBe('{"a":1}')
    expect(init.headers['content-type']).toBe('application/json')
  })

  it('repassa set-cookie do backend', async () => {
    const headers = new Headers({ 'content-type': 'application/json' })
    headers.append('set-cookie', 'site_sid=1; Path=/; HttpOnly')
    headers.append('set-cookie', 'site_pref=2; Path=/')
    fetchMock.mockResolvedValue(new Response('{}', { status: 200, headers }))

    const res = await GET(
      new NextRequest('http://site.test/api/backend/public/v1/session'),
      ctx('public', 'v1', 'session')
    )

    expect(res.headers.getSetCookie()).toEqual([
      'site_sid=1; Path=/; HttpOnly',
      'site_pref=2; Path=/'
    ])
  })

  it('repassa Retry-After do 429 (o site precisa saber quando tentar de novo)', async () => {
    fetchMock.mockResolvedValue(
      new Response('{}', {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '120' }
      })
    )

    const res = await POST(
      new NextRequest('http://site.test/api/backend/public/v1/auth/login', {
        method: 'POST',
        body: '{}'
      }),
      ctx('public', 'v1', 'auth', 'login')
    )

    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('120')
  })

  it('devolve 502 quando o backend não responde', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'))

    const res = await GET(
      new NextRequest('http://site.test/api/backend/public/v1/products'),
      ctx('public', 'v1', 'products')
    )

    expect(res.status).toBe(502)
  })
})
