// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as login } from './auth/login/route'
import { POST as resetPassword } from './auth/reset-password/route'
import { POST as backendProxy } from './backend/[...path]/route'

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined })
}))

const SECRET = 'segredo-sintetico-do-proxy'
const fetchMock = vi.fn()

const request = (path: string, headers: Record<string, string> = {}) =>
  new NextRequest(`http://painel.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ token: 't', password: 'Senha12345!' })
  })

const routes = {
  login: (headers?: Record<string, string>) =>
    login(request('/api/auth/login', headers)),
  'reset-password': (headers?: Record<string, string>) =>
    resetPassword(request('/api/auth/reset-password', headers)),
  proxy: (headers?: Record<string, string>) =>
    backendProxy(request('/api/backend/auth/forgot-password', headers), {
      params: Promise.resolve({ path: ['auth', 'forgot-password'] })
    })
}

const sent = () => {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  return {
    url,
    headers: new Headers(init.headers),
    body: init.body as string
  }
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('BACKEND_URL', 'http://backend.interno:3000/')
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.publica.test')
  vi.stubEnv('SITE_PROXY_SECRET', SECRET)
  vi.stubEnv('TRUST_PROXY_HOPS', '')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe.each(Object.entries(routes))('rota %s do painel', (_name, call) => {
  it('envia o segredo e o IP do cliente ao backend interno', async () => {
    await call({ 'x-forwarded-for': '203.0.113.7' })

    expect(sent().url.startsWith('http://backend.interno:3000/auth/')).toBe(
      true
    )
    expect(sent().headers.get('x-preciosas-proxy-secret')).toBe(SECRET)
    expect(sent().headers.get('x-preciosas-client-ip')).toBe('203.0.113.7')
  })

  it('não repassa cabeçalhos x-preciosas-* do navegador nem o começo do X-Forwarded-For', async () => {
    await call({
      'x-forwarded-for': '6.6.6.6, 203.0.113.7',
      'x-preciosas-client-ip': '6.6.6.6',
      'x-preciosas-proxy-secret': 'forjado'
    })

    expect(sent().headers.get('x-preciosas-proxy-secret')).toBe(SECRET)
    expect(sent().headers.get('x-preciosas-client-ip')).toBe('203.0.113.7')
    expect(sent().headers.get('x-forwarded-for')).toBeNull()
  })

  it('TRUST_PROXY_HOPS conta a partir do fim', async () => {
    vi.stubEnv('TRUST_PROXY_HOPS', '2')
    await call({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7, 10.0.0.1' })

    expect(sent().headers.get('x-preciosas-client-ip')).toBe('203.0.113.7')
  })

  it.each([
    ['sem segredo', '', '203.0.113.7'],
    ['sem IP', SECRET, ''],
    ['com IP malformado', SECRET, 'nao-e-ip']
  ])('%s não envia nenhum dos cabeçalhos', async (_caso, secret, forwarded) => {
    vi.stubEnv('SITE_PROXY_SECRET', secret)
    await call({
      ...(forwarded ? { 'x-forwarded-for': forwarded } : {}),
      'x-preciosas-client-ip': '6.6.6.6',
      'x-preciosas-proxy-secret': 'forjado'
    })

    expect(sent().headers.get('x-preciosas-proxy-secret')).toBeNull()
    expect(sent().headers.get('x-preciosas-client-ip')).toBeNull()
  })

  it('sem BACKEND_URL usa NEXT_PUBLIC_API_URL', async () => {
    vi.stubEnv('BACKEND_URL', undefined)
    await call()

    expect(sent().url.startsWith('https://api.publica.test/auth/')).toBe(true)
  })
})

describe('rota reset-password do painel', () => {
  it('chama /auth/reset-password com o corpo que o backend aceita', async () => {
    const response = await routes['reset-password']()

    expect(sent().url).toBe('http://backend.interno:3000/auth/reset-password')
    expect(JSON.parse(sent().body)).toEqual({
      token: 't',
      newPassword: 'Senha12345!'
    })
    expect(response.status).toBe(200)
  })

  it('repassa o status de erro do backend (429 não vira 500)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    fetchMock.mockImplementation(async () =>
      Response.json({ message: 'Muitas tentativas' }, { status: 429 })
    )

    const response = await routes['reset-password']()

    expect(response.status).toBe(429)
  })
})

describe('segredo do proxy', () => {
  const src = fileURLToPath(new URL('../..', import.meta.url))
  const sources = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => ({
      file: relative(src, join(src, file)),
      text: readFileSync(join(src, file), 'utf8')
    }))

  it('só o helper de servidor o lê, e só rotas de API importam o helper', () => {
    const readers = sources.filter(({ text }) =>
      text.includes('SITE_PROXY_SECRET')
    )
    expect(readers.map(({ file }) => file)).toEqual(['lib/backend-server.ts'])

    const importers = sources.filter(({ text }) =>
      /from '[^']*\/backend-server'/.test(text)
    )
    expect(importers.map(({ file }) => file).sort()).toEqual([
      'app/api/auth/login/route.ts',
      'app/api/auth/logout/route.ts',
      'app/api/auth/reset-password/route.ts',
      'app/api/backend/[...path]/route.ts'
    ])
  })
})
