// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as login } from './auth/login/route'
import { POST as logout } from './auth/logout/route'
import { POST as resetPassword } from './auth/reset-password/route'
import {
  DELETE as proxyDelete,
  GET as proxyGet,
  POST as proxyPost
} from './backend/[...path]/route'

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined })
}))

const fetchMock = vi.fn()
const context = { params: Promise.resolve({ path: ['customers'] }) }
const JSON_BODY = JSON.stringify({ token: 't', password: 'Senha12345!' })

type Init = {
  method?: string
  headers?: Record<string, string>
  body?: string | ReadableStream<Uint8Array>
}

// Atrás do Caddy a URL interna difere do endereço público; vale o Host.
const request = (path: string, { headers, body, method = 'POST' }: Init) =>
  new NextRequest(`http://admin:3000${path}`, {
    method,
    headers: { host: 'app.preciosas.test', ...headers },
    body,
    ...(body ? { duplex: 'half' as const } : {})
  })

const json = { 'content-type': 'application/json' }

const routes = {
  login: (init: Init) => login(request('/api/auth/login', init)),
  'reset-password': (init: Init) =>
    resetPassword(request('/api/auth/reset-password', init)),
  proxy: (init: Init) =>
    proxyPost(request('/api/backend/customers', init), context)
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => vi.unstubAllGlobals())

describe.each(Object.entries(routes))('escrita pela rota %s', (_name, call) => {
  it.each([
    ['outro site', { 'sec-fetch-site': 'cross-site' }],
    ['outro subdomínio', { 'sec-fetch-site': 'same-site' }],
    ['Origin de fora', { origin: 'https://preciosas.test' }],
    ['Origin null', { origin: 'null' }]
  ])('recusa %s com 403, sem chamar o backend', async (_caso, headers) => {
    const response = await call({
      headers: { ...json, ...headers } as Record<string, string>,
      body: JSON_BODY
    })

    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(['text/plain', 'application/x-www-form-urlencoded', ''])(
    'recusa corpo com Content-Type "%s" (415)',
    async (type) => {
      const response = await call({
        headers: { 'content-type': type },
        body: JSON_BODY
      })

      expect(response.status).toBe(415)
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['da própria origem', { 'sec-fetch-site': 'same-origin' }],
    ['com Origin igual ao Host', { origin: 'https://app.preciosas.test' }]
  ])('aceita pedido %s', async (_caso, headers) => {
    await call({
      headers: { ...json, ...headers } as Record<string, string>,
      body: JSON_BODY
    })

    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('recusa corpo grande demais sem Content-Length (413)', async () => {
    let sent = 0
    const chunk = new Uint8Array(64 * 1024).fill(97)
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1
        // Sem o teto a leitura iria até o fim dos 32 MiB.
        if (sent > 512) controller.close()
        else controller.enqueue(chunk)
      }
    })

    const response = await call({ headers: json, body })

    expect(response.status).toBe(413)
    expect(sent).toBeLessThan(64)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('escritas sem corpo e leituras', () => {
  it('DELETE e POST sem corpo dispensam Content-Type', async () => {
    const headers = { 'sec-fetch-site': 'same-origin' }
    await proxyDelete(
      request('/api/backend/customers', { method: 'DELETE', headers }),
      context
    )
    await proxyPost(request('/api/backend/customers', { headers }), context)

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('logout de outro site não apaga o cookie', async () => {
    const response = await logout(
      request('/api/auth/logout', {
        headers: { 'sec-fetch-site': 'cross-site' }
      })
    )

    expect(response.status).toBe(403)
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('GET não passa pela conferência de origem', async () => {
    await proxyGet(
      request('/api/backend/customers', {
        method: 'GET',
        headers: { 'sec-fetch-site': 'cross-site' }
      }),
      context
    )

    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
