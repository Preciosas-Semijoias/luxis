import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import {
  BASE_BODY,
  CPF_A,
  CPF_B,
  ProfileHarness,
  buildProfileApp,
  cpfFrom,
  seedLegacy
} from './harness'

const GENERIC =
  'Não foi possível concluir o cadastro. Verifique os dados ou fale com o suporte.'

/** Corpo do erro sem hora e sem stack de dev (o resto precisa ser idêntico). */
const shape = (res: { statusCode: number; json: () => any }) => {
  const { timestamp: _t, stack: _s, ...rest } = res.json()
  return { status: res.statusCode, body: rest }
}

describe('CPF no perfil', () => {
  let h: ProfileHarness
  beforeEach(async () => {
    h = await buildProfileApp()
  })
  afterEach(async () => {
    await h.app.close()
  })

  it('CPF inválido: 400 sem repetir o valor', async () => {
    const { cookie } = await h.signUp()
    await h.patch(cookie, BASE_BODY)
    const res = await h.patch(cookie, { cpf: '111.111.111-11' })
    expect(res.statusCode).toBe(400)
    expect(res.body).not.toContain('11111111111')
    expect(res.body).not.toContain('111.111.111-11')
    const curto = await h.patch(cookie, { cpf: '123' })
    expect(curto.statusCode).toBe(400)
  })

  it('CPF fica protegido: hash, cifra e máscara; nunca em claro no banco', async () => {
    const { cookie } = await h.signUp()
    await h.patch(cookie, { ...BASE_BODY, cpf: CPF_A })
    const linha = [...h.repo.store.values()][0]
    expect(linha.cpfHash).toBe(h.hasher.hash('52998224725'))
    expect(await h.vault.decrypt(linha.cpfCipher as string, linha.id)).toBe(
      '52998224725'
    )
    expect(linha.cpfMask).toBe('***.***.***-25')
    expect(JSON.stringify([...h.repo.store.values()])).not.toContain(
      '52998224725'
    )
  })

  it('CPF já usado por outra conta: 409 genérico, igual a qualquer outro conflito', async () => {
    const dona = await h.signUp()
    await h.patch(dona.cookie, { ...BASE_BODY, cpf: CPF_A })

    const outra = await h.signUp()
    await h.patch(outra.cookie, BASE_BODY)
    const duplicado = await h.patch(outra.cookie, { cpf: CPF_A })
    expect(duplicado.statusCode).toBe(409)
    expect(duplicado.json().message).toBe(GENERIC)
    // nada ficou gravado na segunda conta
    const dela = [...h.repo.store.values()].find(
      (c) => c.cognitoSub === outra.sub
    )
    expect(dela?.cpfHash).toBeUndefined()

    // outro tipo de conflito: dona troca de CPF depois de cadastrado
    const troca = await h.patch(dona.cookie, { cpf: CPF_B })
    expect(troca.statusCode).toBe(409)
    expect(shape(troca)).toEqual(shape(duplicado))

    // e criação com CPF de outra conta que não é cliente antiga (não vincula)
    const terceira = await h.signUp()
    const conflitoNaCriacao = await h.patch(terceira.cookie, {
      ...BASE_BODY,
      cpf: CPF_A
    })
    expect(shape(conflitoNaCriacao)).toEqual(shape(duplicado))
  })

  it('o mesmo CPF da própria conta é aceito (idempotente)', async () => {
    const { cookie } = await h.signUp()
    await h.patch(cookie, { ...BASE_BODY, cpf: CPF_A })
    const res = await h.patch(cookie, {
      cpf: '529.982.247-25',
      name: 'Maria Souza'
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().name).toBe('Maria Souza')
  })

  it('violação de unicidade na gravação (corrida) também vira o 409 genérico', async () => {
    const dona = await h.signUp()
    await h.patch(dona.cookie, { ...BASE_BODY, cpf: CPF_A })
    const outra = await h.signUp()
    await h.patch(outra.cookie, BASE_BODY)
    // finge que a checagem prévia não viu o CPF (corrida entre duas requisições)
    jest.spyOn(h.repo, 'findByCpfHash').mockResolvedValueOnce(null)
    const res = await h.patch(outra.cookie, { cpf: CPF_A })
    expect(res.statusCode).toBe(409)
    expect(res.json().message).toBe(GENERIC)
  })

  it('limite de tentativas de CPF por conta: 5 por hora, depois 429 com Retry-After', async () => {
    const { cookie } = await h.signUp()
    await h.patch(cookie, BASE_BODY)
    for (let i = 0; i < 5; i++) {
      const r = await h.patch(cookie, { cpf: cpfFrom(100 + i) })
      expect(r.statusCode).toBe(i === 0 ? 200 : 409)
    }
    const estourou = await h.patch(cookie, { cpf: cpfFrom(200) })
    expect(estourou.statusCode).toBe(429)
    expect(Number(estourou.headers['retry-after'])).toBeGreaterThan(0)
    // PATCH sem CPF não conta nem é bloqueado
    expect((await h.patch(cookie, { name: 'Maria Souza' })).statusCode).toBe(
      200
    )
  })

  it('limite de tentativas de CPF por IP: contas diferentes no mesmo IP também esbarram', async () => {
    const ip = { 'x-forwarded-for': '203.0.113.9' }
    let ultimo = 0
    for (let i = 0; i < 25; i++) {
      const c = await h.signUp(undefined, `10.1.${i}.1`)
      await h.patch(c.cookie, BASE_BODY, ip)
      const r = await h.patch(c.cookie, { cpf: cpfFrom(300 + i) }, ip)
      ultimo = r.statusCode
      if (ultimo === 429) break
    }
    expect(ultimo).toBe(429)
  })

  describe('vínculo com cliente antiga (mesmo CPF)', () => {
    it('vincula a conta à linha existente, preserva o id e a carteira, usa os dados da cliente', async () => {
      const antiga = await seedLegacy(h, CPF_A, {
        name: 'Laura Antiga',
        phone: '11911112222'
      })
      h.portfolioHolders.set(antiga.id, 2)

      const { email, sub, cookie } = await h.signUp()
      const res = await h.patch(cookie, {
        name: 'Laura Nova',
        phone: '11988887777',
        acceptTerms: true,
        consentVersion: '2026-12-teste',
        cpf: CPF_A,
        cep: '01310100'
      })
      expect(res.statusCode).toBe(200)
      expect(res.json()).toMatchObject({
        name: 'Laura Nova',
        phone: '11988887777',
        status: 'ACTIVE',
        hasProfile: true
      })
      // nenhuma linha nova: a antiga foi vinculada
      expect(h.repo.store.size).toBe(1)
      const linha = h.repo.store.get(antiga.id)
      expect(linha?.cognitoSub).toBe(sub)
      expect(linha?.email).toBe(email.toLowerCase())
      expect(linha?.status).toBe(CustomerStatus.ACTIVE)
      expect(linha?.name.getValue()).toBe('Laura Nova')
      // a carteira das revendedoras continua apontando para o mesmo id
      expect(await h.portfolio.countPortfoliosWithCustomer(antiga.id)).toBe(2)
      // a cifra nova vale para o id da linha vinculada (contexto de cifra)
      expect(await h.vault.decrypt(linha?.cpfCipher as string, antiga.id)).toBe(
        '52998224725'
      )
    })

    it('exige e-mail verificado na conta (Cognito) para vincular', async () => {
      await seedLegacy(h, CPF_A)
      const { email, sub } = await h.signUp()
      jest.spyOn(h.cognito, 'adminGetUserBySub').mockResolvedValue({
        sub,
        email,
        emailVerified: true,
        confirmed: false
      })
      const token = h.cognito.issueAccessToken(sub, email)
      const res = await h.patch(`preciosas_session=${token}`, {
        ...BASE_BODY,
        cpf: CPF_A
      })
      expect(res.statusCode).toBe(409)
      expect(res.json().message).toBe(GENERIC)
    })

    it('e-mail trocado no Cognito sem verificação não vincula nem é gravado', async () => {
      const antiga = await seedLegacy(h, CPF_A)
      const { sub, cookie } = await h.signUp()
      jest.spyOn(h.cognito, 'adminGetUserBySub').mockResolvedValue({
        sub,
        email: 'vitima@exemplo.test',
        emailVerified: false,
        confirmed: true
      })
      const vinculo = await h.patch(cookie, { ...BASE_BODY, cpf: CPF_A })
      expect(vinculo.statusCode).toBe(409)
      const novo = await h.patch(cookie, BASE_BODY)
      expect(novo.statusCode).toBe(400)
      expect(h.repo.store.size).toBe(1)
      expect(h.repo.store.get(antiga.id)?.email).toBeUndefined()
      expect(await h.repo.findByEmail('vitima@exemplo.test')).toBeNull()
    })

    it('linha antiga que já tem conta não é vinculada de novo', async () => {
      const dona = await h.signUp()
      await h.patch(dona.cookie, { ...BASE_BODY, cpf: CPF_A })
      const outra = await h.signUp()
      const res = await h.patch(outra.cookie, { ...BASE_BODY, cpf: CPF_A })
      expect(res.statusCode).toBe(409)
    })

    it('conta que já tem perfil próprio não absorve a linha antiga (suporte resolve)', async () => {
      const antiga = await seedLegacy(h, CPF_A)
      const { cookie } = await h.signUp()
      await h.patch(cookie, BASE_BODY)
      const res = await h.patch(cookie, { cpf: CPF_A })
      expect(res.statusCode).toBe(409)
      expect(res.json().message).toBe(GENERIC)
      expect(h.repo.store.get(antiga.id)?.cognitoSub).toBeUndefined()
    })
  })
})
