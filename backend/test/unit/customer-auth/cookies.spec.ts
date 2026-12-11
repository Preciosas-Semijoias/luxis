import {
  buildApp,
  cookieHeader,
  Harness,
  PASS,
  registerConfirmed,
  SITE_ORIGIN
} from './harness'

const SESSION = 'preciosas_session'
const REFRESH = 'preciosas_refresh'

describe('customer-auth: cookies e tokens', () => {
  describe.each([
    ['production', true],
    ['development', false],
    ['test', false]
  ] as const)('NODE_ENV=%s', (env, secure) => {
    let h: Harness
    beforeEach(async () => {
      h = await buildApp({ env })
    })
    afterEach(() => h.app.close())

    it(`login define os cookies (Secure=${secure}), HttpOnly, SameSite=Lax e paths`, async () => {
      const email = await registerConfirmed(h.post)
      const res = await h.post('login', { email, password: PASS })
      expect(res.statusCode).toBe(200)
      const session = res.cookies.find((c) => c.name === SESSION) as any
      const refresh = res.cookies.find((c) => c.name === REFRESH) as any
      expect(session).toBeDefined()
      expect(refresh).toBeDefined()
      for (const c of [session, refresh]) {
        expect(c.httpOnly).toBe(true)
        expect(c.sameSite).toBe('Lax')
        expect(!!c.secure).toBe(secure)
      }
      expect(session.path).toBe('/')
      expect(refresh.path).toBe('/public/v1/auth')
      // maxAge da sessão = expiresIn do Cognito (3600 s no fake); refresh = 30 dias
      expect(session.maxAge).toBe(3600)
      expect(refresh.maxAge).toBe(30 * 24 * 3600)
    })
  })

  let h: Harness
  beforeEach(async () => {
    h = await buildApp({ env: 'production' })
  })
  afterEach(() => h.app.close())

  it('login/confirm(com senha)/refresh não devolvem tokens no corpo quando há cookies', async () => {
    const email = await registerConfirmed(h.post)
    const login = await h.post('login', { email, password: PASS })
    const body = JSON.parse(login.body)
    expect(body).toEqual({ authenticated: true })
    const tokenValues = login.cookies.map((c) => c.value)
    for (const t of tokenValues) expect(login.body).not.toContain(t)

    const refreshed = await h.post(
      'refresh',
      {},
      { cookie: cookieHeader(login) }
    )
    expect(refreshed.statusCode).toBe(200)
    expect(JSON.parse(refreshed.body)).toEqual({ authenticated: true })
    expect(refreshed.cookies.find((c) => c.name === SESSION)).toBeDefined()

    const email2 = 'nova.cliente@example.com'
    await h.post('sign-up', { email: email2, password: PASS })
    const confirm = await h.post('confirm', {
      email: email2,
      code: '123456',
      password: PASS
    })
    expect(confirm.statusCode).toBe(200)
    expect(JSON.parse(confirm.body)).toEqual({ authenticated: true })
    expect(confirm.cookies.find((c) => c.name === SESSION)).toBeDefined()
  })

  it('confirm sem senha confirma a conta mas não abre sessão', async () => {
    const email = 'sem.senha@example.com'
    await h.post('sign-up', { email, password: PASS })
    const confirm = await h.post('confirm', { email, code: '123456' })
    expect(confirm.statusCode).toBe(200)
    expect(JSON.parse(confirm.body)).toEqual({ authenticated: false })
    expect(confirm.cookies).toHaveLength(0)
  })

  it('X-Preciosas-Client: bearer devolve os tokens no corpo, sem cookies e sem exigir Origin', async () => {
    const email = await registerConfirmed(h.post)
    const res = await h.app.inject({
      method: 'POST',
      url: '/public/v1/auth/login',
      payload: { email, password: PASS },
      headers: { 'x-preciosas-client': 'bearer' } // sem Origin
    })
    expect(res.statusCode).toBe(200)
    expect(res.cookies).toHaveLength(0)
    const body = JSON.parse(res.body)
    expect(body).toMatchObject({
      authenticated: true,
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      expiresIn: 3600
    })

    // O access token abre a sessão por Authorization: Bearer.
    const session = await h.app.inject({
      method: 'GET',
      url: '/public/v1/auth/session',
      headers: { authorization: `Bearer ${body.accessToken}` }
    })
    expect(session.statusCode).toBe(200)

    // Refresh por corpo, também sem Origin.
    const refreshed = await h.app.inject({
      method: 'POST',
      url: '/public/v1/auth/refresh',
      payload: { refreshToken: body.refreshToken },
      headers: { 'x-preciosas-client': 'bearer' }
    })
    expect(refreshed.statusCode).toBe(200)
    expect(JSON.parse(refreshed.body).accessToken).toEqual(expect.any(String))

    // Logout por corpo revoga o refresh: depois disso o refresh falha.
    const out = await h.app.inject({
      method: 'POST',
      url: '/public/v1/auth/logout',
      payload: { refreshToken: body.refreshToken },
      headers: { 'x-preciosas-client': 'bearer' }
    })
    expect(out.statusCode).toBe(204)
    const again = await h.app.inject({
      method: 'POST',
      url: '/public/v1/auth/refresh',
      payload: { refreshToken: body.refreshToken },
      headers: { 'x-preciosas-client': 'bearer' }
    })
    expect(again.statusCode).toBe(401)
  })

  it('modo cookie não aceita o refresh pelo corpo', async () => {
    const email = await registerConfirmed(h.post)
    const login = await h.app.inject({
      method: 'POST',
      url: '/public/v1/auth/login',
      payload: { email, password: PASS },
      headers: { 'x-preciosas-client': 'bearer' }
    })
    const { refreshToken } = JSON.parse(login.body)
    const res = await h.post('refresh', { refreshToken })
    expect(res.statusCode).toBe(401)
  })

  it('refresh sem cookie ou com refresh inválido: 401 genérico', async () => {
    const none = await h.post('refresh', {})
    expect(none.statusCode).toBe(401)
    const bad = await h.post('refresh', {}, { cookie: `${REFRESH}=lixo` })
    expect(bad.statusCode).toBe(401)
  })

  it('logout revoga o refresh, limpa os cookies e é idempotente (204 sempre)', async () => {
    const email = await registerConfirmed(h.post)
    const login = await h.post('login', { email, password: PASS })
    const cookie = cookieHeader(login)
    const out = await h.post('logout', {}, { cookie })
    expect(out.statusCode).toBe(204)
    expect(out.body).toBe('')
    for (const name of [SESSION, REFRESH]) {
      const c = out.cookies.find((x) => x.name === name) as any
      expect(c).toBeDefined()
      expect(c.value).toBe('')
      expect(c.httpOnly).toBe(true)
      expect(c.secure).toBe(true)
    }
    expect((out.cookies.find((x) => x.name === REFRESH) as any).path).toBe(
      '/public/v1/auth'
    )
    // o refresh antigo não vale mais
    const reuse = await h.post('refresh', {}, { cookie })
    expect(reuse.statusCode).toBe(401)
    // de novo, sem nada: continua 204
    const again = await h.post('logout', {})
    expect(again.statusCode).toBe(204)
  })

  it('session responde 200 com cookie válido e 401 sem', async () => {
    const email = await registerConfirmed(h.post)
    const login = await h.post('login', { email, password: PASS })
    const ok = await h.app.inject({
      method: 'GET',
      url: '/public/v1/auth/session',
      headers: { cookie: cookieHeader(login) }
    })
    expect(ok.statusCode).toBe(200)
    expect(JSON.parse(ok.body)).toEqual({ authenticated: true })
    expect(ok.headers['cache-control']).toContain('no-store')
    const no = await h.app.inject({
      method: 'GET',
      url: '/public/v1/auth/session'
    })
    expect(no.statusCode).toBe(401)
  })

  it('origem permitida é a do CORS_ORIGINS', () => {
    expect(SITE_ORIGIN).toBe('https://site.example.com')
  })
})
