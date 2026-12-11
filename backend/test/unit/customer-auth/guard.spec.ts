import {
  buildApp,
  cookieHeader,
  Harness,
  PASS,
  registerConfirmed,
  SITE_ORIGIN
} from './harness'

describe('customer-auth: CustomerAuthGuard e separação do JWT interno', () => {
  let h: Harness
  beforeEach(async () => {
    h = await buildApp({ env: 'production' })
  })
  afterEach(() => h.app.close())

  const me = (headers: Record<string, string>) =>
    h.app.inject({ method: 'GET', url: '/probe/me', headers })

  const login = async () => {
    const email = await registerConfirmed(h.post)
    const res = await h.app.inject({
      method: 'POST',
      url: '/public/v1/auth/login',
      payload: { email, password: PASS },
      headers: { 'x-preciosas-client': 'bearer' }
    })
    return { email, ...JSON.parse(res.body) } as {
      email: string
      accessToken: string
      refreshToken: string
    }
  }

  it('token válido por Bearer ou cookie: 200 com {sub, email}', async () => {
    const t = await login()
    const byBearer = await me({ authorization: `Bearer ${t.accessToken}` })
    expect(byBearer.statusCode).toBe(200)
    expect(JSON.parse(byBearer.body)).toEqual({
      sub: expect.any(String),
      email: t.email
    })
    const byCookie = await me({ cookie: `preciosas_session=${t.accessToken}` })
    expect(byCookie.statusCode).toBe(200)
  })

  it('sem token: 401', async () => {
    expect((await me({})).statusCode).toBe(401)
    expect((await me({ authorization: 'Bearer ' })).statusCode).toBe(401)
    expect((await me({ authorization: 'Basic abc' })).statusCode).toBe(401)
  })

  it('token adulterado: 401', async () => {
    const t = await login()
    const [a, b, c] = t.accessToken.split('.')
    const forged = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(b, 'base64url').toString()),
        sub: 'outra-pessoa'
      })
    ).toString('base64url')
    for (const bad of [
      `${a}.${b}.${c}x`,
      `${a}.${forged}.${c}`,
      'lixo',
      `${a}.${b}`
    ]) {
      expect((await me({ authorization: `Bearer ${bad}` })).statusCode).toBe(
        401
      )
      expect(
        (await me({ cookie: `preciosas_session=${bad}` })).statusCode
      ).toBe(401)
    }
  })

  it('token expirado: 401', async () => {
    const expired = h.cognito.issueAccessToken('fake-sub-1', 'a@b.com', -10)
    expect((await me({ authorization: `Bearer ${expired}` })).statusCode).toBe(
      401
    )
  })

  it('token_use=id: 401', async () => {
    const email = await registerConfirmed(h.post)
    const tokens = await h.cognito.login(email, PASS)
    expect(
      (await me({ authorization: `Bearer ${tokens.idToken}` })).statusCode
    ).toBe(401)
  })

  it('token interno (admin/revendedora): 401, por Bearer e por cookie', async () => {
    expect(
      (await me({ authorization: `Bearer ${h.internalJwt}` })).statusCode
    ).toBe(401)
    expect(
      (await me({ cookie: `preciosas_session=${h.internalJwt}` })).statusCode
    ).toBe(401)
    const session = await h.app.inject({
      method: 'GET',
      url: '/public/v1/auth/session',
      headers: { authorization: `Bearer ${h.internalJwt}` }
    })
    expect(session.statusCode).toBe(401)
  })

  it('o 401 é sempre o mesmo, qualquer que seja a falha', async () => {
    const t = await login()
    const expired = h.cognito.issueAccessToken('s', 'a@b.com', -10)
    const bodies = new Set<string>()
    for (const headers of <Record<string, string>[]>[
      {},
      { authorization: `Bearer ${t.accessToken}x` },
      { authorization: `Bearer ${expired}` },
      { authorization: `Bearer ${h.internalJwt}` }
    ]) {
      const r = await me(headers)
      expect(r.statusCode).toBe(401)
      const { timestamp: _t, ...rest } = JSON.parse(r.body)
      bodies.add(JSON.stringify(rest))
    }
    expect(bodies.size).toBe(1)
  })

  it('token de cliente NÃO abre rota interna (Bearer, cookie de sessão e cookie interno)', async () => {
    const t = await login()
    const internal = (headers: Record<string, string>) =>
      h.app.inject({ method: 'GET', url: '/internal/ping', headers })
    expect((await internal({})).statusCode).toBe(401)
    expect(
      (await internal({ authorization: `Bearer ${t.accessToken}` })).statusCode
    ).toBe(401)
    expect(
      (await internal({ cookie: `preciosas_session=${t.accessToken}` }))
        .statusCode
    ).toBe(401)
    expect(
      (await internal({ cookie: `preciosas_auth_token=${t.accessToken}` }))
        .statusCode
    ).toBe(401)
    // controle: o token interno de verdade abre a rota interna
    expect(
      (await internal({ authorization: `Bearer ${h.internalJwt}` })).statusCode
    ).toBe(200)
  })

  it('guard + Origin reutilizáveis: POST por cookie exige Origin, por Bearer não', async () => {
    const t = await login()
    const echo = (headers: Record<string, string>) =>
      h.app.inject({ method: 'POST', url: '/probe/echo', headers })
    const cookie = `preciosas_session=${t.accessToken}`
    expect((await echo({ cookie })).statusCode).toBe(403)
    expect(
      (await echo({ cookie, origin: 'https://evil.example.com' })).statusCode
    ).toBe(403)
    expect((await echo({ cookie, origin: SITE_ORIGIN })).statusCode).toBe(201)
    expect(
      (await echo({ authorization: `Bearer ${t.accessToken}` })).statusCode
    ).toBe(201)
    // sem autenticação: 401 (a identidade é checada antes)
    expect((await echo({ origin: SITE_ORIGIN })).statusCode).toBe(401)
  })

  it('cookies de login pela API abrem a sessão', async () => {
    const email = await registerConfirmed(h.post)
    const res = await h.post('login', { email, password: PASS })
    const ok = await me({ cookie: cookieHeader(res) })
    expect(ok.statusCode).toBe(200)
  })
})
