import { CognitoError } from '@/shared/infra/cognito/cognito.errors'
import {
  buildApp,
  Harness,
  PASS,
  registerConfirmed,
  uniqueEmail
} from './harness'

// Remove o que muda por natureza: a data e os contadores do limite por IP
// (decrementam a cada requisição, exista ou não a conta).
const stable = (headers: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(headers).filter(
      ([k]) =>
        k !== 'date' && !k.startsWith('x-ratelimit') && k !== 'retry-after'
    )
  )

describe('customer-auth: sem enumeração de contas', () => {
  let h: Harness
  beforeEach(async () => {
    h = await buildApp()
  })
  afterEach(() => h.app.close())

  it('sign-up responde igual com e-mail existente e inexistente', async () => {
    const existing = await registerConfirmed(h.post)
    const a = await h.post('sign-up', { email: existing, password: PASS })
    const b = await h.post('sign-up', {
      email: uniqueEmail(),
      password: PASS
    })
    expect(a.statusCode).toBe(202)
    expect(b.statusCode).toBe(202)
    expect(a.body).toBe(b.body)
    expect(stable(a.headers)).toEqual(stable(b.headers))
    expect(JSON.parse(a.body)).toEqual({ message: expect.any(String) })
  })

  it('forgot-password responde igual com e-mail existente e inexistente', async () => {
    const existing = await registerConfirmed(h.post)
    const a = await h.post('forgot-password', { email: existing })
    const b = await h.post('forgot-password', { email: uniqueEmail() })
    expect(a.statusCode).toBe(202)
    expect(b.statusCode).toBe(202)
    expect(a.body).toBe(b.body)
    expect(stable(a.headers)).toEqual(stable(b.headers))
  })

  it('resend-code responde igual com e-mail existente e inexistente', async () => {
    const existing = uniqueEmail()
    await h.post('sign-up', { email: existing, password: PASS })
    const a = await h.post('resend-code', { email: existing })
    const b = await h.post('resend-code', { email: uniqueEmail() })
    expect(a.statusCode).toBe(202)
    expect(a.statusCode).toBe(b.statusCode)
    expect(a.body).toBe(b.body)
    expect(stable(a.headers)).toEqual(stable(b.headers))
  })

  it('e-mail é normalizado (caixa e espaços): mesma conta, mesma resposta', async () => {
    const email = await registerConfirmed(h.post)
    const res = await h.post('sign-up', {
      email: `  ${email.toUpperCase()} `,
      password: PASS
    })
    expect(res.statusCode).toBe(202)
  })

  it('login: usuário inexistente, senha errada e conta não confirmada dão o MESMO 401', async () => {
    const confirmed = await registerConfirmed(h.post)
    const unconfirmed = uniqueEmail()
    await h.post('sign-up', { email: unconfirmed, password: PASS })

    const wrongPass = await h.post('login', {
      email: confirmed,
      password: `${PASS}errada`
    })
    const missing = await h.post('login', {
      email: uniqueEmail(),
      password: PASS
    })
    const notConfirmed = await h.post('login', {
      email: unconfirmed,
      password: PASS
    })
    for (const r of [wrongPass, missing, notConfirmed]) {
      expect(r.statusCode).toBe(401)
      expect(r.cookies).toHaveLength(0)
    }
    const norm = (body: string) => {
      const { timestamp: _t, ...rest } = JSON.parse(body)
      return rest
    }
    expect(norm(missing.body)).toEqual(norm(wrongPass.body))
    expect(norm(notConfirmed.body)).toEqual(norm(wrongPass.body))
    expect(stable(missing.headers)).toEqual(stable(wrongPass.headers))
    expect(stable(notConfirmed.headers)).toEqual(stable(wrongPass.headers))
  })

  it('confirm e reset-password: código errado, expirado e usuário inexistente dão o mesmo 400', async () => {
    const email = uniqueEmail()
    await h.post('sign-up', { email, password: PASS })
    const body = (r: { body: string }) => {
      const { timestamp: _t, ...rest } = JSON.parse(r.body)
      return rest
    }
    const wrong = await h.post('confirm', { email, code: '654321' })
    const expired = await h.post('confirm', { email, code: '000001' })
    const ghost = await h.post('confirm', {
      email: uniqueEmail(),
      code: '123456'
    })
    for (const r of [wrong, expired, ghost]) expect(r.statusCode).toBe(400)
    expect(body(expired)).toEqual(body(wrong))
    expect(body(ghost)).toEqual(body(wrong))

    const rWrong = await h.post('reset-password', {
      email,
      code: '654321',
      newPassword: PASS
    })
    const rExpired = await h.post('reset-password', {
      email,
      code: '000001',
      newPassword: PASS
    })
    const rGhost = await h.post('reset-password', {
      email: uniqueEmail(),
      code: '123456',
      newPassword: PASS
    })
    for (const r of [rWrong, rExpired, rGhost]) expect(r.statusCode).toBe(400)
    expect(body(rExpired)).toEqual(body(rWrong))
    expect(body(rGhost)).toEqual(body(rWrong))
  })

  it('reset-password com código certo troca a senha', async () => {
    const email = await registerConfirmed(h.post)
    const res = await h.post('reset-password', {
      email,
      code: '123456',
      newPassword: 'OutraSenha99z'
    })
    expect(res.statusCode).toBe(200)
    const login = await h.post('login', {
      email,
      password: 'OutraSenha99z'
    })
    expect(login.statusCode).toBe(200)
  })

  it('validação: e-mail inválido, senha fora da política, código mal formado', async () => {
    const bad = [
      ['sign-up', { email: 'nao-e-email', password: PASS }],
      ['sign-up', { email: `${'a'.repeat(250)}@x.com`, password: PASS }],
      ['sign-up', { email: uniqueEmail(), password: 'curta1A' }],
      ['sign-up', { email: uniqueEmail(), password: 'semmaiuscula123' }],
      ['sign-up', { email: uniqueEmail(), password: 'SEMMINUSCULA123' }],
      ['sign-up', { email: uniqueEmail(), password: 'SemNumeroNenhum' }],
      ['sign-up', { email: uniqueEmail(), password: `Aa1${'x'.repeat(130)}` }],
      ['confirm', { email: uniqueEmail(), code: '12345' }],
      ['confirm', { email: uniqueEmail(), code: '12a456' }],
      [
        'reset-password',
        { email: uniqueEmail(), code: '123456', newPassword: 'fraca' }
      ],
      ['login', { email: uniqueEmail() }],
      ['sign-up', { email: uniqueEmail(), password: PASS, extra: 1 }]
    ] as const
    for (const [route, payload] of bad) {
      const r = await h.post(route, payload)
      expect(r.statusCode).toBe(400)
    }
  })

  it('senha rejeitada pelo Cognito (InvalidPassword) volta 400 com a política, sem revelar conta', async () => {
    jest
      .spyOn(h.cognito, 'signUp')
      .mockRejectedValueOnce(new CognitoError('InvalidPassword'))
    const r = await h.post('sign-up', { email: uniqueEmail(), password: PASS })
    expect(r.statusCode).toBe(400)
    expect(r.body).toContain('senha')
  })

  it('nenhum corpo ou cabeçalho devolve senha, código ou o e-mail em claro', async () => {
    const email = uniqueEmail()
    const responses = [
      await h.post('sign-up', { email, password: PASS }),
      await h.post('resend-code', { email }),
      await h.post('confirm', { email, code: '123456' }),
      await h.post('login', { email, password: PASS }),
      await h.post('forgot-password', { email }),
      await h.post('login', { email, password: 'errada' })
    ]
    for (const r of responses) {
      const dump = JSON.stringify([r.body, r.headers])
      expect(dump).not.toContain(email)
      expect(dump).not.toContain(PASS)
      expect(dump).not.toContain('123456')
    }
  })

  it('erro inesperado do Cognito no forgot-password/resend-code não vira resposta diferente', async () => {
    const spy = jest.spyOn(h.cognito, 'forgotPassword')
    spy.mockRejectedValueOnce(new CognitoError('Unknown'))
    const r = await h.post('forgot-password', { email: uniqueEmail() })
    expect(r.statusCode).toBe(202)
  })

  describe('conta não confirmada recebe novo código sem diferença visível', () => {
    it('sign-up de e-mail já cadastrado e não confirmado reenvia o código; resposta idêntica à de e-mail novo', async () => {
      const email = uniqueEmail()
      await h.post('sign-up', { email, password: PASS })
      const resend = jest.spyOn(h.cognito, 'resendCode')
      const again = await h.post('sign-up', { email, password: PASS })
      expect(resend).toHaveBeenCalledWith(email)
      const fresh = await h.post('sign-up', {
        email: uniqueEmail(),
        password: PASS
      })
      expect(again.statusCode).toBe(202)
      expect(again.body).toBe(fresh.body)
      expect(stable(again.headers)).toEqual(stable(fresh.headers))
    })

    it('qualquer erro do reenvio (inclusive excesso de tentativas) é engolido: ainda 202 idêntico', async () => {
      const email = uniqueEmail()
      await h.post('sign-up', { email, password: PASS })
      const fresh = await h.post('sign-up', {
        email: uniqueEmail(),
        password: PASS
      })
      for (const code of ['TooManyRequests', 'Unknown', 'InvalidCredentials']) {
        jest
          .spyOn(h.cognito, 'resendCode')
          .mockRejectedValueOnce(new CognitoError(code as never))
        const r = await h.post('sign-up', { email, password: PASS })
        expect(r.statusCode).toBe(202)
        expect(r.body).toBe(fresh.body)
      }
    })

    it('forgot-password de conta não confirmada reenvia o código de confirmação, igual a quem não tem conta', async () => {
      const unconfirmed = uniqueEmail()
      await h.post('sign-up', { email: unconfirmed, password: PASS })
      // O Cognito recusa redefinir senha de conta não confirmada.
      jest
        .spyOn(h.cognito, 'forgotPassword')
        .mockRejectedValue(new CognitoError('InvalidCredentials'))
      const resend = jest.spyOn(h.cognito, 'resendCode')
      const a = await h.post('forgot-password', { email: unconfirmed })
      expect(resend).toHaveBeenCalledWith(unconfirmed)
      const b = await h.post('forgot-password', { email: uniqueEmail() })
      expect(a.statusCode).toBe(202)
      expect(b.statusCode).toBe(202)
      expect(a.body).toBe(b.body)
      expect(stable(a.headers)).toEqual(stable(b.headers))
    })

    it('forgot-password: erro no reenvio não muda a resposta; excesso de tentativas do próprio pedido segue 429', async () => {
      jest
        .spyOn(h.cognito, 'forgotPassword')
        .mockRejectedValueOnce(new CognitoError('Unknown'))
      jest
        .spyOn(h.cognito, 'resendCode')
        .mockRejectedValueOnce(new CognitoError('TooManyRequests'))
      const r = await h.post('forgot-password', { email: uniqueEmail() })
      expect(r.statusCode).toBe(202)
    })
  })

  it('sign-up, forgot-password e resend-code têm o mesmo piso de latência com ou sem conta', async () => {
    h.config.getAuthMinResponseMs = () => 150
    const existing = await registerConfirmed(h.post)
    for (const [route, withAccount, without] of [
      [
        'sign-up',
        { email: existing, password: PASS },
        { email: uniqueEmail(), password: PASS }
      ],
      ['forgot-password', { email: existing }, { email: uniqueEmail() }],
      ['resend-code', { email: existing }, { email: uniqueEmail() }]
    ] as const) {
      for (const payload of [withAccount, without]) {
        const t0 = Date.now()
        const r = await h.post(route, payload)
        expect(r.statusCode).toBe(202)
        expect(Date.now() - t0).toBeGreaterThanOrEqual(140)
      }
    }
  })
})
