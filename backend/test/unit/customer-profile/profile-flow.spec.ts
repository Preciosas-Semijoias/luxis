import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { BASE_BODY, CPF_A, ProfileHarness, buildProfileApp } from './harness'

describe('perfil da cliente: GET/PATCH /public/v1/me', () => {
  let h: ProfileHarness
  beforeEach(async () => {
    h = await buildProfileApp()
  })
  afterEach(async () => {
    await h.app.close()
  })

  it('sem sessão: 401 em GET e PATCH', async () => {
    expect((await h.me()).statusCode).toBe(401)
    expect((await h.patch(undefined, BASE_BODY)).statusCode).toBe(401)
  })

  it('fluxo completo: GET pendente, PATCH cria, GET ativa', async () => {
    const { email, cookie } = await h.signUp()

    const antes = await h.me(cookie)
    expect(antes.statusCode).toBe(200)
    expect(antes.json()).toEqual({
      email,
      status: 'PENDING_PROFILE',
      hasProfile: false
    })
    // o GET não cria nada
    expect(h.repo.store.size).toBe(0)

    // primeira chamada: só nome, telefone e termos -> perfil incompleto
    const criado = await h.patch(cookie, BASE_BODY)
    expect(criado.statusCode).toBe(200)
    expect(criado.json()).toMatchObject({
      email,
      name: 'Maria Silva',
      phone: '11987654321',
      status: 'PENDING_PROFILE',
      hasProfile: true,
      marketingConsent: false
    })
    expect(criado.json().termsAcceptedAt).toEqual(expect.any(String))
    expect(h.repo.store.size).toBe(1)

    // completa com CPF e CEP -> ACTIVE
    const ativo = await h.patch(cookie, { cpf: CPF_A, cep: '01310-100' })
    expect(ativo.statusCode).toBe(200)
    expect(ativo.json()).toMatchObject({
      status: 'ACTIVE',
      cpfMask: '***.***.***-25',
      cep: '01310100',
      hasProfile: true
    })
    expect(h.repo.store.size).toBe(1)

    const depois = await h.me(cookie)
    expect(depois.json()).toMatchObject({
      email,
      name: 'Maria Silva',
      status: 'ACTIVE',
      cpfMask: '***.***.***-25'
    })
    const linha = [...h.repo.store.values()][0]
    expect(linha.status).toBe(CustomerStatus.ACTIVE)
    expect(linha.email).toBe(email)
    expect(linha.lat).toBe(-23.55)
    expect(linha.lng).toBe(-46.63)
  })

  it('a primeira chamada exige nome, telefone e aceite dos termos', async () => {
    const { cookie } = await h.signUp()
    expect((await h.patch(cookie, { cep: '01310100' })).statusCode).toBe(400)
    expect(
      (await h.patch(cookie, { name: 'Maria Silva', acceptTerms: true }))
        .statusCode
    ).toBe(400)
    expect(
      (await h.patch(cookie, { ...BASE_BODY, acceptTerms: false })).statusCode
    ).toBe(400)
    const semTermos = { name: BASE_BODY.name, phone: BASE_BODY.phone }
    expect((await h.patch(cookie, semTermos)).statusCode).toBe(400)
    expect(h.repo.store.size).toBe(0)
  })

  it('o aceite grava a versão do texto; sem a versão ou com versão inválida é 400', async () => {
    const { cookie } = await h.signUp()
    const { consentVersion: _v, ...semVersao } = BASE_BODY
    expect((await h.patch(cookie, semVersao)).statusCode).toBe(400)
    expect(
      (await h.patch(cookie, { ...BASE_BODY, consentVersion: 'x y;<' }))
        .statusCode
    ).toBe(400)
    expect(h.repo.store.size).toBe(0)

    expect((await h.patch(cookie, BASE_BODY)).statusCode).toBe(200)
    const linha = [...h.repo.store.values()][0]
    expect(linha.termsVersion).toBe('2026-12-teste')

    // reenviar com outra versão não reescreve o aceite já registrado
    await h.patch(cookie, {
      acceptTerms: true,
      consentVersion: '2027-01-outra'
    })
    expect([...h.repo.store.values()][0].termsVersion).toBe('2026-12-teste')
  })

  it('a versão não vaza no perfil nem no JSON da entidade', async () => {
    const { cookie } = await h.signUp()
    const res = await h.patch(cookie, BASE_BODY)
    expect(JSON.stringify(res.json())).not.toContain('2026-12-teste')
    expect(JSON.stringify([...h.repo.store.values()])).not.toContain(
      '2026-12-teste'
    )
  })

  it('valida nome, telefone e CEP (400)', async () => {
    const { cookie } = await h.signUp()
    expect(
      (await h.patch(cookie, { ...BASE_BODY, name: 'maria' })).statusCode
    ).toBe(400)
    expect(
      (await h.patch(cookie, { ...BASE_BODY, phone: '123' })).statusCode
    ).toBe(400)
    expect(
      (await h.patch(cookie, { ...BASE_BODY, cep: '123' })).statusCode
    ).toBe(400)
    expect(
      (await h.patch(cookie, { ...BASE_BODY, cep: '0131010a' })).statusCode
    ).toBe(400)
  })

  it('campos desconhecidos (status, email, cognitoSub, lat) são recusados', async () => {
    const { cookie } = await h.signUp()
    for (const extra of [
      { status: 'ACTIVE' },
      { email: 'x@example.com' },
      { cognitoSub: 'abc' },
      { lat: 1 }
    ]) {
      expect(
        (await h.patch(cookie, { ...BASE_BODY, ...extra })).statusCode
      ).toBe(400)
    }
  })

  it('termos aceitos uma vez não são apagados nem regravados', async () => {
    const { cookie } = await h.signUp()
    const a = (await h.patch(cookie, BASE_BODY)).json().termsAcceptedAt
    const b = (await h.patch(cookie, { name: 'Maria Souza' })).json()
    expect(b.name).toBe('Maria Souza')
    expect(b.termsAcceptedAt).toBe(a)
  })

  it('consentimento de marketing grava a data a cada mudança e é revogável', async () => {
    const { cookie } = await h.signUp()
    const c = await h.patch(cookie, { ...BASE_BODY, marketingConsent: true })
    expect(c.json().marketingConsent).toBe(true)
    const linha = () => [...h.repo.store.values()][0]
    const primeira = linha().marketingConsentAt
    expect(primeira).toBeInstanceOf(Date)

    // mesmo valor: a data não muda
    await h.patch(cookie, { marketingConsent: true })
    expect(linha().marketingConsentAt).toBe(primeira)

    await new Promise((r) => setTimeout(r, 5))
    const r = await h.patch(cookie, { marketingConsent: false })
    expect(r.json().marketingConsent).toBe(false)
    expect(linha().marketingConsent).toBe(false)
    expect(linha().marketingConsentAt?.getTime()).toBeGreaterThan(
      (primeira as Date).getTime()
    )
  })

  it('geocodifica o CEP em coordenadas grosseiras; só quando o CEP muda', async () => {
    const { cookie } = await h.signUp()
    await h.patch(cookie, { ...BASE_BODY, cep: '01310100' })
    expect(h.geocoding.geocodeCep).toHaveBeenCalledTimes(1)
    expect(h.geocoding.geocodeCep).toHaveBeenCalledWith('01310100')
    await h.patch(cookie, { name: 'Maria Souza', cep: '01310100' })
    expect(h.geocoding.geocodeCep).toHaveBeenCalledTimes(1)
    await h.patch(cookie, { cep: '20040020' })
    expect(h.geocoding.geocodeCep).toHaveBeenCalledTimes(2)
  })

  it('falha de geocodificação não bloqueia: lat/lng nulos e perfil ativo', async () => {
    await h.app.close()
    h = await buildProfileApp({ geocode: 'down' })
    const { cookie } = await h.signUp()
    await h.patch(cookie, { ...BASE_BODY, cep: '01310100' })
    const res = await h.patch(cookie, { cpf: CPF_A })
    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('ACTIVE')
    const linha = [...h.repo.store.values()][0]
    expect(linha.lat).toBeUndefined()
    expect(linha.lng).toBeUndefined()
  })

  it('CEP não encontrado também deixa lat/lng nulos', async () => {
    await h.app.close()
    h = await buildProfileApp({ geocode: null })
    const { cookie } = await h.signUp()
    const res = await h.patch(cookie, { ...BASE_BODY, cep: '00000000' })
    expect(res.statusCode).toBe(200)
    expect([...h.repo.store.values()][0].lat).toBeUndefined()
  })

  it('o e-mail do perfil vem da conta (Cognito), nunca do corpo', async () => {
    const { email, cookie } = await h.signUp()
    await h.patch(cookie, BASE_BODY)
    expect([...h.repo.store.values()][0].email).toBe(email.toLowerCase())
  })

  it('conta apagada no Cognito não recria perfil com o token ainda válido', async () => {
    const { sub, cookie } = await h.signUp()
    await h.cognito.adminDeleteUser(sub)
    expect((await h.me(cookie)).statusCode).toBe(401)
    expect((await h.patch(cookie, BASE_BODY)).statusCode).toBe(401)
    expect(h.repo.store.size).toBe(0)
  })
})
