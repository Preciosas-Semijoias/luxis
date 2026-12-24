// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from './backend/[...path]/route'

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'token-antigo' }) })
}))

const fetchMock = vi.fn()

const call = (path: string[]) =>
  POST(
    new NextRequest(`http://painel.test/api/backend/${path.join('/')}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    }),
    { params: Promise.resolve({ path }) }
  )

const backendAnswers = (status: number) =>
  fetchMock.mockImplementation(
    async () =>
      new Response(status === 204 ? null : '{}', {
        status,
        headers: {
          'set-cookie': 'preciosas_auth_token=token-novo; Path=/; HttpOnly'
        }
      })
  )

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => vi.unstubAllGlobals())

describe('troca de senha pelo proxy do painel', () => {
  it('grava o token novo no cookie do painel', async () => {
    backendAnswers(204)
    const response = await call(['auth', 'change-password'])

    expect(response.status).toBe(204)
    expect(response.cookies.get('preciosas_auth_token')).toMatchObject({
      value: 'token-novo',
      httpOnly: true,
      sameSite: 'lax',
      path: '/'
    })
  })

  it('senha atual errada não mexe no cookie', async () => {
    backendAnswers(400)
    const response = await call(['auth', 'change-password'])

    expect(response.status).toBe(400)
    expect(response.cookies.get('preciosas_auth_token')).toBeUndefined()
  })

  it('outra rota não repassa cookie do backend', async () => {
    backendAnswers(204)
    const response = await call(['customers'])

    expect(response.cookies.get('preciosas_auth_token')).toBeUndefined()
  })
})
