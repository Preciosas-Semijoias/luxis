import * as fs from 'fs'
import * as path from 'path'
import {
  BASE_BODY,
  CPF_A,
  CPF_B,
  ProfileHarness,
  SITE_ORIGIN,
  buildProfileApp,
  collectKeys
} from './harness'

const FORBIDDEN_KEYS = [
  'cpfHash',
  'cpfCipher',
  'cognitoSub',
  'sub',
  'lat',
  'lng',
  'latitude',
  'longitude',
  'password'
]

describe('perfil: privacidade e Origin', () => {
  let h: ProfileHarness
  beforeEach(async () => {
    h = await buildProfileApp()
  })
  afterEach(async () => {
    await h.app.close()
  })

  it('GET e PATCH nunca vazam chaves internas nem o CPF em claro (nem de outra pessoa)', async () => {
    const a = await h.signUp()
    await h.patch(a.cookie, { ...BASE_BODY, cpf: CPF_A, cep: '01310100' })
    const b = await h.signUp()
    const respostas = [
      await h.me(b.cookie),
      await h.patch(b.cookie, {
        ...BASE_BODY,
        name: 'Beatriz Souza',
        cpf: CPF_B,
        cep: '20040020'
      }),
      await h.me(b.cookie),
      await h.patch(b.cookie, { cpf: CPF_A }) // conflito
    ]
    for (const r of respostas) {
      const body = r.body
      const keys = collectKeys(JSON.parse(body))
      expect(FORBIDDEN_KEYS.filter((k) => keys.has(k))).toEqual([])
      expect(body).not.toContain('52998224725')
      expect(body).not.toContain('11144477735')
      expect(body).not.toContain(a.sub)
      expect(body).not.toContain(a.email)
    }
    // cada conta só enxerga os próprios dados
    expect((await h.me(b.cookie)).json().name).toBe('Beatriz Souza')
    expect((await h.me(a.cookie)).json().name).toBe('Maria Silva')
  })

  it('PATCH e DELETE por cookie exigem Origin da lista (403 sem ou com origem estranha)', async () => {
    const c = await h.signUp()
    for (const method of ['PATCH', 'DELETE'] as const) {
      const sem = await h.app.inject({
        method,
        url: '/public/v1/me',
        payload: (method === 'PATCH' ? BASE_BODY : undefined) as never,
        headers: { cookie: c.cookie }
      })
      expect(sem.statusCode).toBe(403)
      const ruim = await h.app.inject({
        method,
        url: '/public/v1/me',
        payload: (method === 'PATCH' ? BASE_BODY : undefined) as never,
        headers: { cookie: c.cookie, origin: 'https://evil.example.com' }
      })
      expect(ruim.statusCode).toBe(403)
    }
    expect(h.repo.store.size).toBe(0)
    expect(await h.cognito.adminGetUserBySub(c.sub)).not.toBeNull()
    const ok = await h.app.inject({
      method: 'PATCH',
      url: '/public/v1/me',
      payload: BASE_BODY as never,
      headers: { cookie: c.cookie, origin: SITE_ORIGIN }
    })
    expect(ok.statusCode).toBe(200)
  })

  it('cliente com Bearer (sem cookie) não precisa de Origin', async () => {
    const c = await h.signUp()
    const token = h.cognito.issueAccessToken(c.sub, c.email)
    const res = await h.app.inject({
      method: 'PATCH',
      url: '/public/v1/me',
      payload: BASE_BODY as never,
      headers: { authorization: `Bearer ${token}` }
    })
    expect(res.statusCode).toBe(200)
  })

  it('respostas de /me não são cacheáveis', async () => {
    const c = await h.signUp()
    expect((await h.me(c.cookie)).headers['cache-control']).toContain(
      'no-store'
    )
    expect(
      (await h.patch(c.cookie, BASE_BODY)).headers['cache-control']
    ).toContain('no-store')
  })

  it('token que não é do Cognito (ex.: o JWT interno) não abre as rotas de cliente', async () => {
    const res = await h.call('GET', '/public/v1/me', undefined, undefined, {
      authorization: 'Bearer abc.def.ghi'
    })
    expect(res.statusCode).toBe(401)
  })
})

describe('código do perfil: nada de dado pessoal em log', () => {
  const dir = path.resolve(__dirname, '../../../src/modules/customer')
  const walk = (d: string): string[] =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(d, e.name)
      return e.isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []
    })

  it('os arquivos do perfil só registram ids/contagens (sem cpf/email/phone/cep em logger)', () => {
    const arquivos = walk(dir).filter((f) => /customer-profile/.test(f))
    expect(arquivos.length).toBeGreaterThan(0)
    const infratores = arquivos.filter((f) =>
      /logger\.(log|warn|error|debug)\([^)]*\b(cpf|email|phone|cep|name)\b/i.test(
        fs.readFileSync(f, 'utf8')
      )
    )
    expect(infratores).toEqual([])
  })
})
