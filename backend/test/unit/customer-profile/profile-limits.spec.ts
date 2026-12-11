import { AuthRateLimiter } from '@/modules/customer-auth/application/services/auth-rate-limiter'
import {
  CPF_CONFLICTS_PER_ACCOUNT,
  CPF_CONFLICTS_PER_IP,
  CustomerProfileLimits
} from '@/modules/customer/application/services/customer-profile-limits'
import { BASE_BODY, CPF_A, ProfileHarness, buildProfileApp } from './harness'

describe('limite de falhas de CPF (409): por conta e por IP', () => {
  afterEach(() => jest.restoreAllMocks())

  it('conta: 5 falhas por hora; libera depois de 1 h', () => {
    const limits = new CustomerProfileLimits(new AuthRateLimiter())
    const now = Date.now()
    for (let i = 0; i < CPF_CONFLICTS_PER_ACCOUNT; i++) {
      expect(limits.cpfConflictBlocked('sub-1', '203.0.113.1').allowed).toBe(
        true
      )
      limits.recordCpfConflict('sub-1', '203.0.113.1')
    }
    expect(limits.cpfConflictBlocked('sub-1', '198.51.100.9').allowed).toBe(
      false
    )
    // outra conta, outro IP: livre
    expect(limits.cpfConflictBlocked('sub-2', '198.51.100.9').allowed).toBe(
      true
    )
    jest.spyOn(Date, 'now').mockReturnValue(now + 61 * 60_000)
    expect(limits.cpfConflictBlocked('sub-1', '198.51.100.9').allowed).toBe(
      true
    )
  })

  it('IP real: 20 falhas por dia (contas diferentes); a janela é de 24 h', () => {
    const limits = new CustomerProfileLimits(new AuthRateLimiter())
    const now = Date.now()
    for (let i = 0; i < CPF_CONFLICTS_PER_IP; i++) {
      limits.recordCpfConflict(`sub-${i}`, '203.0.113.1')
    }
    const blocked = limits.cpfConflictBlocked('sub-novo', '203.0.113.1')
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSec).toBeGreaterThan(0)
    expect(limits.cpfConflictBlocked('sub-novo', '203.0.113.2').allowed).toBe(
      true
    )
    // 2 h depois (a janela de tentativas por hora já abriu) o IP segue bloqueado
    jest.spyOn(Date, 'now').mockReturnValue(now + 2 * 3_600_000)
    expect(limits.cpfConflictBlocked('sub-novo', '203.0.113.1').allowed).toBe(
      false
    )
    jest.spyOn(Date, 'now').mockReturnValue(now + 25 * 3_600_000)
    expect(limits.cpfConflictBlocked('sub-novo', '203.0.113.1').allowed).toBe(
      true
    )
  })
})

describe('PATCH /me: limites por conta/IP (HTTP)', () => {
  let h: ProfileHarness
  afterEach(async () => {
    await h.app.close()
  })

  it('cada 409 de CPF é registrado para a conta e para o IP real; sucesso não conta', async () => {
    h = await buildProfileApp()
    const limits = h.moduleRef.get(CustomerProfileLimits, { strict: false })
    const dono = await h.signUp()
    await h.patch(dono.cookie, { ...BASE_BODY, cpf: CPF_A })

    const ip = '203.0.113.50'
    const intruso = await h.signUp()
    await h.patch(intruso.cookie, BASE_BODY)
    const spy = jest.spyOn(limits, 'recordCpfConflict')
    const r = await h.patch(
      intruso.cookie,
      { cpf: CPF_A },
      { 'x-forwarded-for': ip }
    )
    expect(r.statusCode).toBe(409)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(intruso.sub, ip)

    // PATCH que dá certo (o mesmo CPF da própria conta) não registra falha
    const ok = await h.patch(
      dono.cookie,
      { cpf: CPF_A },
      { 'x-forwarded-for': ip }
    )
    expect(ok.statusCode).toBe(200)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('estourar as falhas de CPF devolve 429 genérico (mesmo sem estourar as tentativas)', async () => {
    h = await buildProfileApp()
    const limits = h.moduleRef.get(CustomerProfileLimits, { strict: false })
    const dono = await h.signUp()
    await h.patch(dono.cookie, { ...BASE_BODY, cpf: CPF_A })

    const ip = '203.0.113.51'
    const intruso = await h.signUp()
    await h.patch(intruso.cookie, BASE_BODY)
    // simula 20 falhas anteriores de outras contas no mesmo IP real (no mesmo dia)
    for (let i = 0; i < CPF_CONFLICTS_PER_IP; i++) {
      limits.recordCpfConflict(`outra-${i}`, ip)
    }
    const bloqueado = await h.patch(
      intruso.cookie,
      { cpf: CPF_A },
      { 'x-forwarded-for': ip }
    )
    expect(bloqueado.statusCode).toBe(429)
    expect(Number(bloqueado.headers['retry-after'])).toBeGreaterThan(0)
    expect(bloqueado.body).not.toContain('CPF')
    // outro IP segue recebendo o 409 de sempre
    const outroIp = await h.patch(
      intruso.cookie,
      { cpf: CPF_A },
      { 'x-forwarded-for': '203.0.113.52' }
    )
    expect(outroIp.statusCode).toBe(409)
  })

  it('troca de CEP: limite diário por conta, 429 genérico; PATCH sem CEP não conta', async () => {
    h = await buildProfileApp({ cepChangesPerDay: 3 })
    const { cookie } = await h.signUp()
    await h.patch(cookie, BASE_BODY)
    for (let i = 0; i < 3; i++) {
      const r = await h.patch(cookie, { cep: `0100100${i}` })
      expect(r.statusCode).toBe(200)
    }
    const estourou = await h.patch(cookie, { cep: '01001009' })
    expect(estourou.statusCode).toBe(429)
    expect(Number(estourou.headers['retry-after'])).toBeGreaterThan(0)
    expect(estourou.json().message).toBe(
      'Muitas tentativas. Tente novamente mais tarde.'
    )
    // sem CEP no corpo, o PATCH segue livre
    expect((await h.patch(cookie, { name: 'Maria Souza' })).statusCode).toBe(
      200
    )
    // outra conta não é afetada
    const outra = await h.signUp()
    await h.patch(outra.cookie, BASE_BODY)
    expect((await h.patch(outra.cookie, { cep: '01001000' })).statusCode).toBe(
      200
    )
  })
})
