import {
  buildApp,
  cookieHeader,
  Harness,
  PASS,
  registerConfirmed,
  SITE_ORIGIN
} from './harness'

describe('customer-auth: Origin (CSRF) em POST por cookie', () => {
  let h: Harness
  beforeEach(async () => {
    h = await buildApp({ env: 'production' })
  })
  afterEach(() => h.app.close())

  const raw = (url: string, payload: object, headers: Record<string, string>) =>
    h.app.inject({
      method: 'POST',
      url: `/public/v1/auth/${url}`,
      payload: payload as never,
      headers
    })

  it('sem Origin: 403', async () => {
    const email = await registerConfirmed(h.post)
    const res = await raw('login', { email, password: PASS }, {})
    expect(res.statusCode).toBe(403)
    expect(res.cookies).toHaveLength(0)
  })

  it('Origin fora da lista: 403 (inclui prefixo parecido e esquema diferente)', async () => {
    const email = await registerConfirmed(h.post)
    for (const origin of [
      'https://evil.example.com',
      `${SITE_ORIGIN}.evil.com`,
      'http://site.example.com',
      'null'
    ]) {
      const res = await raw('login', { email, password: PASS }, { origin })
      expect(res.statusCode).toBe(403)
    }
  })

  it('Origin certo: passa', async () => {
    const email = await registerConfirmed(h.post)
    const res = await raw(
      'login',
      { email, password: PASS },
      { origin: SITE_ORIGIN }
    )
    expect(res.statusCode).toBe(200)
  })

  it('refresh e logout por cookie também exigem Origin', async () => {
    const email = await registerConfirmed(h.post)
    const login = await h.post('login', { email, password: PASS })
    const cookie = cookieHeader(login)
    for (const route of ['refresh', 'logout']) {
      const semOrigin = await raw(route, {}, { cookie })
      expect(semOrigin.statusCode).toBe(403)
      const errada = await raw(
        route,
        {},
        { cookie, origin: 'https://evil.example.com' }
      )
      expect(errada.statusCode).toBe(403)
    }
    // o logout bloqueado não pode ter revogado nada: o refresh ainda funciona
    const ok = await raw('refresh', {}, { cookie, origin: SITE_ORIGIN })
    expect(ok.statusCode).toBe(200)
  })

  it('Authorization: Bearer dispensa o Origin', async () => {
    const email = await registerConfirmed(h.post)
    const res = await raw(
      'logout',
      {},
      { authorization: 'Bearer qualquer', 'x-preciosas-client': 'bearer' }
    )
    expect(res.statusCode).toBe(204)
    const login = await raw(
      'login',
      { email, password: PASS },
      { 'x-preciosas-client': 'bearer' }
    )
    expect(login.statusCode).toBe(200)
  })

  it('X-Preciosas-Client: bearer NÃO dispensa o Origin quando o navegador mandou cookies da sessão', async () => {
    const email = await registerConfirmed(h.post)
    const login = await h.post('login', { email, password: PASS })
    const res = await raw(
      'logout',
      {},
      { cookie: cookieHeader(login), 'x-preciosas-client': 'bearer' }
    )
    expect(res.statusCode).toBe(403)
  })

  it('GET não exige Origin', async () => {
    const res = await h.app.inject({
      method: 'GET',
      url: '/public/v1/auth/session'
    })
    expect(res.statusCode).toBe(401) // e não 403
  })

  it('CORS_ORIGINS=* só vale fora de produção', async () => {
    const prod = await buildApp({ env: 'production', origins: ['*'] })
    const r1 = await prod.post('sign-up', {
      email: 'a@example.com',
      password: PASS
    })
    expect(r1.statusCode).toBe(403)
    await prod.app.close()
    const dev = await buildApp({ env: 'development', origins: ['*'] })
    const r2 = await dev.post('sign-up', {
      email: 'a@example.com',
      password: PASS
    })
    expect(r2.statusCode).toBe(202)
    await dev.app.close()
  })
})
