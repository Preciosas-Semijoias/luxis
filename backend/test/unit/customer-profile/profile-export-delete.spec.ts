import { ANONYMIZED_NAME } from '@/modules/customer/domain/anonymization'
import { CognitoError } from '@/shared/infra/cognito/cognito.errors'
import {
  BASE_BODY,
  CPF_A,
  CPF_B,
  ProfileHarness,
  buildProfileApp,
  collectKeys
} from './harness'

describe('GET /public/v1/me/export', () => {
  let h: ProfileHarness
  beforeEach(async () => {
    h = await buildProfileApp()
  })
  afterEach(async () => {
    await h.app.close()
  })

  const complete = async (cpf: string, cep = '01310100') => {
    const c = await h.signUp()
    await h.patch(c.cookie, {
      ...BASE_BODY,
      cpf,
      cep,
      marketingConsent: true
    })
    return c
  }
  const exportOf = (cookie?: string) =>
    h.call('GET', '/public/v1/me/export', cookie)

  it('sem sessão: 401', async () => {
    expect((await exportOf()).statusCode).toBe(401)
  })

  it('devolve todos os dados da própria cliente, com o CPF decifrado, e no-store', async () => {
    const c = await complete(CPF_A)
    const res = await exportOf(c.cookie)
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toContain('no-store')
    const body = res.json()
    expect(body.profile).toMatchObject({
      email: c.email.toLowerCase(),
      name: 'Maria Silva',
      phone: '11987654321',
      cpf: '52998224725',
      cpfMask: '***.***.***-25',
      cep: '01310100',
      status: 'ACTIVE'
    })
    expect(body.consents.terms.acceptedAt).toEqual(expect.any(String))
    expect(body.consents.terms.version).toBe('2026-12-teste')
    expect(body.consents.marketing).toMatchObject({ granted: true })
    expect(body.consents.marketing.updatedAt).toEqual(expect.any(String))
    expect(body.orders).toEqual([])
    expect(body.exportedAt).toEqual(expect.any(String))
  })

  it('o CPF decifrado é só da dona: outra conta nunca recebe o CPF alheio', async () => {
    const a = await complete(CPF_A)
    const b = await complete(CPF_B, '20040020')
    const doA = JSON.stringify((await exportOf(a.cookie)).json())
    const doB = JSON.stringify((await exportOf(b.cookie)).json())
    expect(doA).toContain('52998224725')
    expect(doA).not.toContain('11144477735')
    expect(doB).toContain('11144477735')
    expect(doB).not.toContain('52998224725')
  })

  it('sem perfil: 404', async () => {
    const c = await h.signUp()
    expect((await exportOf(c.cookie)).statusCode).toBe(404)
  })

  it('limite estrito: 3 por hora por conta, depois 429', async () => {
    const c = await complete(CPF_A)
    for (let i = 0; i < 3; i++) {
      expect((await exportOf(c.cookie)).statusCode).toBe(200)
    }
    const r = await exportOf(c.cookie)
    expect(r.statusCode).toBe(429)
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0)
    // outra conta não é afetada
    const d = await complete(CPF_B)
    expect((await exportOf(d.cookie)).statusCode).toBe(200)
  })

  it('não traz hash, cifra, sub nem lat/lng', async () => {
    const c = await complete(CPF_A)
    const keys = collectKeys((await exportOf(c.cookie)).json())
    for (const k of ['cpfHash', 'cpfCipher', 'cognitoSub', 'lat', 'lng']) {
      expect(keys.has(k)).toBe(false)
    }
  })
})

describe('DELETE /public/v1/me', () => {
  let h: ProfileHarness
  beforeEach(async () => {
    h = await buildProfileApp()
  })
  afterEach(async () => {
    await h.app.close()
  })

  const del = (cookie?: string, headers?: Record<string, string>) =>
    h.call('DELETE', '/public/v1/me', cookie, undefined, headers)
  const complete = async () => {
    const c = await h.signUp()
    await h.patch(c.cookie, { ...BASE_BODY, cpf: CPF_A, cep: '01310100' })
    const id = [...h.repo.store.values()][0].id
    return { ...c, id }
  }

  it('sem sessão: 401; sem Origin: 403', async () => {
    expect((await del()).statusCode).toBe(401)
    const c = await complete()
    const semOrigin = await h.app.inject({
      method: 'DELETE',
      url: '/public/v1/me',
      headers: { cookie: c.cookie }
    })
    expect(semOrigin.statusCode).toBe(403)
    expect(h.repo.store.size).toBe(1)
    expect(await h.cognito.adminGetUserBySub(c.sub)).not.toBeNull()
  })

  it('sem vendas e sem carteira: apaga a conta no Cognito e a linha', async () => {
    const c = await complete()
    const res = await del(c.cookie)
    expect(res.statusCode).toBe(204)
    expect(await h.cognito.adminGetUserBySub(c.sub)).toBeNull()
    expect(h.repo.store.has(c.id)).toBe(false)
  })

  it('com vendas: anonimiza a linha (nada pessoal sobra) e apaga a conta', async () => {
    const c = await complete()
    h.repo.withSales.add(c.id)
    const res = await del(c.cookie)
    expect(res.statusCode).toBe(204)
    const linha = h.repo.store.get(c.id)
    expect(linha?.name.getValue()).toBe(ANONYMIZED_NAME)
    expect(linha?.status).toBe('DELETED')
    expect(linha?.email).toBeUndefined()
    expect(linha?.cpfHash).toBeUndefined()
    expect(linha?.cpfCipher).toBeUndefined()
    expect(linha?.cpfMask).toBeUndefined()
    expect(linha?.cep).toBeUndefined()
    expect(linha?.lat).toBeUndefined()
    expect(linha?.cognitoSub).toBeUndefined()
    expect(linha?.marketingConsent).toBe(false)
    expect(linha?.termsAcceptedAt).toBeUndefined()
    expect(await h.cognito.adminGetUserBySub(c.sub)).toBeNull()
    // o CPF pode ser usado de novo por outra conta
    const outra = await h.signUp()
    const r = await h.patch(outra.cookie, { ...BASE_BODY, cpf: CPF_A })
    expect(r.statusCode).toBe(200)
  })

  it('em carteira de revendedora mas sem vendas: também anonimiza', async () => {
    const c = await complete()
    h.portfolioHolders.set(c.id, 1)
    expect((await del(c.cookie)).statusCode).toBe(204)
    expect(h.repo.store.get(c.id)?.status).toBe('DELETED')
    expect(h.repo.store.get(c.id)?.name.getValue()).toBe(ANONYMIZED_NAME)
  })

  it('limpa os cookies de sessão', async () => {
    const c = await complete()
    const res = await del(c.cookie)
    const nomes = res.cookies.map((k) => k.name).sort()
    expect(nomes).toEqual(['preciosas_refresh', 'preciosas_session'])
    for (const k of res.cookies) expect(k.value).toBe('')
  })

  it('idempotente: o segundo DELETE (mesmo token) não dá 500', async () => {
    const c = await complete()
    h.repo.withSales.add(c.id)
    expect((await del(c.cookie)).statusCode).toBe(204)
    const segundo = await del(c.cookie)
    expect([204, 401]).toContain(segundo.statusCode)
    expect(h.repo.store.get(c.id)?.status).toBe('DELETED')
  })

  it('conta sem perfil também pode ser apagada', async () => {
    const c = await h.signUp()
    expect((await del(c.cookie)).statusCode).toBe(204)
    expect(await h.cognito.adminGetUserBySub(c.sub)).toBeNull()
  })

  it('falha do Cognito: NÃO anonimiza e devolve 502 genérico para repetir', async () => {
    const c = await complete()
    h.repo.withSales.add(c.id)
    const spy = jest
      .spyOn(h.cognito, 'adminDeleteUser')
      .mockRejectedValueOnce(new CognitoError('Unknown', 'quebrou'))
    const res = await del(c.cookie)
    expect(res.statusCode).toBe(502)
    expect(res.body).not.toContain('quebrou')
    const linha = h.repo.store.get(c.id)
    expect(linha?.status).toBe('ACTIVE')
    expect(linha?.cpfHash).toBeDefined()
    expect(linha?.cognitoSub).toBe(c.sub)
    // repetir funciona
    spy.mockRestore()
    expect((await del(c.cookie)).statusCode).toBe(204)
    expect(h.repo.store.get(c.id)?.status).toBe('DELETED')
  })

  it('conta que já sumiu do Cognito (retentativa) ainda é anonimizada', async () => {
    const c = await complete()
    h.repo.withSales.add(c.id)
    jest
      .spyOn(h.cognito, 'adminDeleteUser')
      .mockRejectedValueOnce(new CognitoError('InvalidCredentials'))
    expect((await del(c.cookie)).statusCode).toBe(204)
    expect(h.repo.store.get(c.id)?.status).toBe('DELETED')
  })
})
