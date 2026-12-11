import { CognitoError } from '@/shared/infra/cognito/cognito.errors'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'

const EMAIL = 'maria@example.com'
const PASS = 'Senha@12345'

describe('FakeCognitoAdapter', () => {
  let cognito: FakeCognitoAdapter
  beforeEach(() => {
    cognito = new FakeCognitoAdapter()
  })

  const confirmed = async () => {
    const { userSub } = await cognito.signUp(EMAIL, PASS)
    await cognito.confirmSignUp(EMAIL, '123456')
    return userSub
  }

  it('cadastra, confirma com 123456 e faz login', async () => {
    const sub = await confirmed()
    const tokens = await cognito.login(EMAIL, PASS)
    expect(tokens.expiresIn).toBeGreaterThan(0)
    await expect(
      cognito.verifyAccessToken(tokens.accessToken)
    ).resolves.toEqual({ sub, email: EMAIL })
  })

  it('signUp duplicado falha com UserExists', async () => {
    await cognito.signUp(EMAIL, PASS)
    await expect(cognito.signUp(EMAIL, PASS)).rejects.toMatchObject({
      code: 'UserExists'
    })
  })

  it('código errado falha com CodeMismatch', async () => {
    await cognito.signUp(EMAIL, PASS)
    await expect(cognito.confirmSignUp(EMAIL, '000000')).rejects.toMatchObject({
      code: 'CodeMismatch'
    })
  })

  it('código 000001 simula expirado (CodeExpired)', async () => {
    await cognito.signUp(EMAIL, PASS)
    await expect(cognito.confirmSignUp(EMAIL, '000001')).rejects.toMatchObject({
      code: 'CodeExpired'
    })
  })

  it('login sem confirmar falha com UserNotConfirmed', async () => {
    await cognito.signUp(EMAIL, PASS)
    await expect(cognito.login(EMAIL, PASS)).rejects.toMatchObject({
      code: 'UserNotConfirmed'
    })
  })

  it('senha errada e usuário inexistente dão InvalidCredentials', async () => {
    await confirmed()
    await expect(cognito.login(EMAIL, 'errada')).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
    await expect(cognito.login('x@y.com', PASS)).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
  })

  it('refresh devolve novo access token; revokeToken invalida o refresh', async () => {
    await confirmed()
    const t = await cognito.login(EMAIL, PASS)
    const r = await cognito.refresh(t.refreshToken, EMAIL)
    await expect(
      cognito.verifyAccessToken(r.accessToken)
    ).resolves.toMatchObject({ email: EMAIL })
    await cognito.revokeToken(t.refreshToken)
    await expect(cognito.refresh(t.refreshToken, EMAIL)).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
  })

  it('globalSignOut invalida os refresh tokens do usuário', async () => {
    await confirmed()
    const t = await cognito.login(EMAIL, PASS)
    await cognito.globalSignOut(t.accessToken)
    await expect(cognito.refresh(t.refreshToken, EMAIL)).rejects.toBeInstanceOf(
      CognitoError
    )
  })

  it('esqueci a senha: confirma com 123456 e troca a senha', async () => {
    await confirmed()
    await cognito.forgotPassword(EMAIL)
    await expect(
      cognito.confirmForgotPassword(EMAIL, '111111', 'Nova@12345')
    ).rejects.toMatchObject({ code: 'CodeMismatch' })
    await cognito.confirmForgotPassword(EMAIL, '123456', 'Nova@12345')
    await expect(cognito.login(EMAIL, PASS)).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
    await expect(cognito.login(EMAIL, 'Nova@12345')).resolves.toBeDefined()
  })

  it('forgotPassword de e-mail inexistente não revela nada (não lança)', async () => {
    await expect(
      cognito.forgotPassword('nao@existe.com')
    ).resolves.toBeUndefined()
  })

  it('resendCode exige usuário existente', async () => {
    await cognito.signUp(EMAIL, PASS)
    await expect(cognito.resendCode(EMAIL)).resolves.toBeUndefined()
  })

  it('adminGet por sub e e-mail; adminDeleteUser remove', async () => {
    const sub = await confirmed()
    await expect(cognito.adminGetUserByEmail(EMAIL)).resolves.toMatchObject({
      sub,
      email: EMAIL,
      confirmed: true
    })
    await expect(cognito.adminGetUserBySub(sub)).resolves.toMatchObject({
      email: EMAIL
    })
    await cognito.adminDeleteUser(sub)
    await expect(cognito.adminGetUserBySub(sub)).resolves.toBeNull()
    await expect(cognito.login(EMAIL, PASS)).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
  })

  it('verifyAccessToken rejeita token adulterado, de id e expirado', async () => {
    await confirmed()
    const t = await cognito.login(EMAIL, PASS)
    await expect(
      cognito.verifyAccessToken(`${t.accessToken}x`)
    ).rejects.toMatchObject({ code: 'InvalidCredentials' })
    await expect(
      cognito.verifyAccessToken(t.idToken ?? '')
    ).rejects.toMatchObject({ code: 'InvalidCredentials' })
    const expired = cognito.issueAccessToken('sub-x', EMAIL, -10)
    await expect(cognito.verifyAccessToken(expired)).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
  })

  it('listUnconfirmedUsersOlderThan lista só não confirmadas mais velhas que N dias, com limite', async () => {
    await cognito.signUp('velha@example.com', PASS)
    await cognito.signUp('nova@example.com', PASS)
    await cognito.signUp('confirmada@example.com', PASS)
    await cognito.confirmSignUp('confirmada@example.com', '123456')
    cognito.backdate('velha@example.com', 8)
    cognito.backdate('confirmada@example.com', 30)
    const old = await cognito.listUnconfirmedUsersOlderThan(7)
    expect(old.map((u) => u.email)).toEqual(['velha@example.com'])
    await cognito.signUp('velha2@example.com', PASS)
    cognito.backdate('velha2@example.com', 9)
    await expect(
      cognito.listUnconfirmedUsersOlderThan(7, 1)
    ).resolves.toHaveLength(1)
  })
})
