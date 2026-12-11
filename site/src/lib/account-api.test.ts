// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  checkSession,
  createOrder,
  getMe,
  login,
  markWaOpened,
  setSessionHint,
  signUp
} from './account-api'

const fetchMock = vi.fn()

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  window.localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('account-api', () => {
  it('chama o proxy same-origin com cookies e sem cache', async () => {
    fetchMock.mockResolvedValue(json(202, { message: 'ok' }))

    await signUp({ email: 'a@b.com', password: 'Abcdefghi1' })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/backend/public/v1/auth/sign-up')
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('same-origin')
    expect(init.cache).toBe('no-store')
    expect(JSON.parse(init.body)).toEqual({
      email: 'a@b.com',
      password: 'Abcdefghi1'
    })
  })

  it('devolve o nome do erro do backend e marca falha de rede', async () => {
    fetchMock.mockResolvedValueOnce(
      json(409, { error: 'PROFILE_INCOMPLETE', message: 'x' })
    )
    const conflict = await createOrder({
      items: [{ slug: 'colar', quantity: 1 }]
    })
    expect(conflict).toMatchObject({
      ok: false,
      status: 409,
      error: 'PROFILE_INCOMPLETE'
    })

    fetchMock.mockRejectedValueOnce(new TypeError('failed'))
    const down = await getMe()
    expect(down).toMatchObject({ ok: false, status: 0, network: true })
  })

  it('login guarda só a dica (nada de token) e sessão sem dica não tenta renovar', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { authenticated: true }))
    await login({ email: 'a@b.com', password: 'x' })
    expect(window.localStorage.getItem('preciosas_sessao')).toBe('1')
    expect(JSON.stringify({ ...window.localStorage })).not.toMatch(
      /token|senha|password/i
    )

    setSessionHint(false)
    expect(await checkSession()).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1) // só o login: sem a dica não consulta a sessão
  })

  it('com a dica, 401 na sessão renova e confirma', async () => {
    setSessionHint(true)
    fetchMock
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(200, { authenticated: true }))

    expect(await checkSession()).toBe(true)
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/backend/public/v1/auth/refresh'
    )
  })

  it('rota autenticada: 401 renova e repete uma vez; refresh falho limpa a dica', async () => {
    setSessionHint(true)
    fetchMock
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(200, { authenticated: true }))
      .mockResolvedValueOnce(json(200, { email: 'a@b.com' }))
    const ok = await getMe()
    expect(ok.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(3)

    fetchMock.mockReset()
    fetchMock
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(401, {}))
    const falhou = await getMe()
    expect(falhou.status).toBe(401)
    expect(window.localStorage.getItem('preciosas_sessao')).toBeNull()
  })

  it('wa-opened escapa o código na URL', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    await markWaOpened('A/B?')
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/backend/public/v1/orders/A%2FB%3F/wa-opened'
    )
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH')
  })
})

describe('createOrder (carrinho)', () => {
  it('envia só slug e quantidade e devolve o 409 ITEMS_UNAVAILABLE com unavailableSlugs', async () => {
    fetchMock.mockResolvedValueOnce(
      json(409, {
        error: 'ITEMS_UNAVAILABLE',
        message: 'x',
        unavailableSlugs: ['anel-lua']
      })
    )
    const result = await createOrder({
      items: [
        { slug: 'colar', quantity: 2 },
        { slug: 'anel-lua', quantity: 1 }
      ]
    })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      items: [
        { slug: 'colar', quantity: 2 },
        { slug: 'anel-lua', quantity: 1 }
      ]
    })
    expect(result).toMatchObject({
      ok: false,
      status: 409,
      error: 'ITEMS_UNAVAILABLE'
    })
    expect(result.data).toMatchObject({ unavailableSlugs: ['anel-lua'] })
  })
})
