import { AwsCognitoAdapter } from '@/shared/infra/cognito/aws-cognito.adapter'
import { computeSecretHash } from '@/shared/infra/cognito/secret-hash'
import { CognitoErrorCode } from '@/shared/infra/cognito/cognito.errors'

// Cliente do SDK simulado: registra os comandos e responde com o que o teste mandar.
function fakeClient() {
  const calls: { name: string; input: any }[] = []
  let responder: (name: string, input: any) => any = () => ({})
  return {
    calls,
    respond: (fn: (name: string, input: any) => any) => {
      responder = fn
    },
    send: jest.fn(async (command: any) => {
      const name = command.constructor.name
      calls.push({ name, input: command.input })
      const out = responder(name, command.input)
      if (out instanceof Error) throw out
      return out
    })
  }
}

const awsError = (name: string) => Object.assign(new Error(name), { name })
const verifier = { verify: jest.fn() }

const build = (client: ReturnType<typeof fakeClient>, secret?: string) =>
  new AwsCognitoAdapter({
    client,
    clientId: 'cid',
    clientSecret: secret,
    verifier
  })

describe('AwsCognitoAdapter', () => {
  it('signUp envia e-mail como Username e devolve sub', async () => {
    const c = fakeClient()
    c.respond(() => ({ UserSub: 'sub-1', UserConfirmed: false }))
    await expect(build(c).signUp('a@b.com', 'Senha@123')).resolves.toEqual({
      userSub: 'sub-1',
      confirmed: false
    })
    expect(c.calls[0].name).toBe('SignUpCommand')
    expect(c.calls[0].input).toMatchObject({
      ClientId: 'cid',
      Username: 'a@b.com',
      Password: 'Senha@123',
      UserAttributes: [{ Name: 'email', Value: 'a@b.com' }]
    })
    expect(c.calls[0].input.SecretHash).toBeUndefined()
  })

  it('com segredo, inclui SECRET_HASH em signUp, login e confirmação', async () => {
    const c = fakeClient()
    c.respond((name) =>
      name === 'InitiateAuthCommand'
        ? {
            AuthenticationResult: {
              AccessToken: 'a',
              IdToken: 'i',
              RefreshToken: 'r',
              ExpiresIn: 3600
            }
          }
        : { UserSub: 's' }
    )
    const adapter = build(c, 'segredo')
    const expected = computeSecretHash('a@b.com', 'cid', 'segredo')
    await adapter.signUp('a@b.com', 'x')
    await adapter.confirmSignUp('a@b.com', '123456')
    await adapter.login('a@b.com', 'x')
    for (const call of c.calls)
      expect(
        call.input.SecretHash ?? call.input.AuthParameters?.SECRET_HASH
      ).toBe(expected)
  })

  it('login usa USER_PASSWORD_AUTH e mapeia os tokens', async () => {
    const c = fakeClient()
    c.respond(() => ({
      AuthenticationResult: {
        AccessToken: 'acc',
        IdToken: 'idt',
        RefreshToken: 'ref',
        ExpiresIn: 1800
      }
    }))
    await expect(build(c).login('a@b.com', 'pw')).resolves.toEqual({
      accessToken: 'acc',
      idToken: 'idt',
      refreshToken: 'ref',
      expiresIn: 1800
    })
    expect(c.calls[0].input).toMatchObject({
      AuthFlow: 'USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: 'a@b.com', PASSWORD: 'pw' }
    })
  })

  it('login com desafio (sem AuthenticationResult) vira Unknown', async () => {
    const c = fakeClient()
    c.respond(() => ({ ChallengeName: 'NEW_PASSWORD_REQUIRED' }))
    await expect(build(c).login('a@b.com', 'pw')).rejects.toMatchObject({
      code: 'Unknown'
    })
  })

  it('refresh usa REFRESH_TOKEN_AUTH e mantém o refresh token quando não vem outro', async () => {
    const c = fakeClient()
    c.respond(() => ({
      AuthenticationResult: { AccessToken: 'novo', ExpiresIn: 3600 }
    }))
    const out = await build(c, 's').refresh('ref-antigo', 'sub-1')
    expect(out).toMatchObject({
      accessToken: 'novo',
      refreshToken: 'ref-antigo'
    })
    expect(c.calls[0].input).toMatchObject({
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      AuthParameters: {
        REFRESH_TOKEN: 'ref-antigo',
        SECRET_HASH: computeSecretHash('sub-1', 'cid', 's')
      }
    })
  })

  it('revokeToken, globalSignOut e operações de senha chamam os comandos certos', async () => {
    const c = fakeClient()
    const adapter = build(c, 's')
    await adapter.revokeToken('ref')
    await adapter.globalSignOut('acc')
    await adapter.forgotPassword('a@b.com')
    await adapter.confirmForgotPassword('a@b.com', '123456', 'Nova@123')
    await adapter.resendCode('a@b.com')
    expect(c.calls.map((x) => x.name)).toEqual([
      'RevokeTokenCommand',
      'GlobalSignOutCommand',
      'ForgotPasswordCommand',
      'ConfirmForgotPasswordCommand',
      'ResendConfirmationCodeCommand'
    ])
    expect(c.calls[0].input).toMatchObject({
      Token: 'ref',
      ClientId: 'cid',
      ClientSecret: 's'
    })
    expect(c.calls[3].input).toMatchObject({
      ConfirmationCode: '123456',
      Password: 'Nova@123'
    })
  })

  it('adminDeleteUser exige o pool e usa o sub como Username', async () => {
    const c = fakeClient()
    const adapter = new AwsCognitoAdapter({
      client: c,
      clientId: 'cid',
      userPoolId: 'us-east-2_POOL',
      verifier
    })
    await adapter.adminDeleteUser('sub-9')
    expect(c.calls[0]).toMatchObject({
      name: 'AdminDeleteUserCommand',
      input: { UserPoolId: 'us-east-2_POOL', Username: 'sub-9' }
    })
    await expect(
      build(fakeClient()).adminDeleteUser('x')
    ).rejects.toMatchObject({ code: 'Unknown' })
  })

  it('adminGetUserBySub devolve null quando não existe e mapeia atributos', async () => {
    const c = fakeClient()
    const adapter = new AwsCognitoAdapter({
      client: c,
      clientId: 'cid',
      userPoolId: 'us-east-2_POOL',
      verifier
    })
    c.respond(() => ({
      Username: 'sub-9',
      UserStatus: 'CONFIRMED',
      UserAttributes: [
        { Name: 'sub', Value: 'sub-9' },
        { Name: 'email', Value: 'a@b.com' },
        { Name: 'email_verified', Value: 'true' }
      ]
    }))
    await expect(adapter.adminGetUserBySub('sub-9')).resolves.toEqual({
      sub: 'sub-9',
      email: 'a@b.com',
      emailVerified: true,
      confirmed: true
    })
    c.respond(() => awsError('UserNotFoundException'))
    await expect(adapter.adminGetUserBySub('sub-9')).resolves.toBeNull()
  })

  it('emailVerified só é verdadeiro com email_verified="true"; sem o atributo, só se o provedor for local', async () => {
    const c = fakeClient()
    const user = (verified?: string) => ({
      Username: 'sub-9',
      UserStatus: 'CONFIRMED',
      UserAttributes: [
        { Name: 'email', Value: 'a@b.com' },
        ...(verified ? [{ Name: 'email_verified', Value: verified }] : [])
      ]
    })
    const read = async (verified?: string, local?: boolean) => {
      c.respond(() => user(verified))
      const adapter = new AwsCognitoAdapter({
        client: c,
        clientId: 'cid',
        userPoolId: 'us-east-2_POOL',
        verifier,
        assumeVerifiedWhenAbsent: local
      })
      return (await adapter.adminGetUserBySub('sub-9'))?.emailVerified
    }
    await expect(read('true')).resolves.toBe(true)
    await expect(read('false')).resolves.toBe(false)
    await expect(read()).resolves.toBe(false)
    // O cognito-local não grava email_verified na confirmação do cadastro.
    await expect(read(undefined, true)).resolves.toBe(true)
    await expect(read('false', true)).resolves.toBe(false)
  })

  it('adminGetUserByEmail usa ListUsers com filtro de e-mail', async () => {
    const c = fakeClient()
    const adapter = new AwsCognitoAdapter({
      client: c,
      clientId: 'cid',
      userPoolId: 'us-east-2_POOL',
      verifier
    })
    c.respond(() => ({
      Users: [
        {
          Username: 'sub-1',
          UserStatus: 'UNCONFIRMED',
          Attributes: [
            { Name: 'sub', Value: 'sub-1' },
            { Name: 'email', Value: 'a@b.com' }
          ]
        }
      ]
    }))
    await expect(adapter.adminGetUserByEmail('a@b.com')).resolves.toEqual({
      sub: 'sub-1',
      email: 'a@b.com',
      emailVerified: false,
      confirmed: false
    })
    expect(c.calls[0].input.Filter).toBe('email = "a@b.com"')
  })

  it('adminGetUserByEmail recusa aspas no e-mail (injeção no filtro)', async () => {
    const c = fakeClient()
    const adapter = new AwsCognitoAdapter({
      client: c,
      clientId: 'cid',
      userPoolId: 'us-east-2_POOL',
      verifier
    })
    await expect(adapter.adminGetUserByEmail('a"@b.com')).resolves.toBeNull()
    expect(c.calls).toHaveLength(0)
  })

  it('verifyAccessToken delega ao verificador de JWT', async () => {
    verifier.verify.mockResolvedValueOnce({ sub: 's', email: undefined })
    await expect(build(fakeClient()).verifyAccessToken('jwt')).resolves.toEqual(
      {
        sub: 's',
        email: undefined
      }
    )
    expect(verifier.verify).toHaveBeenCalledWith('jwt')
  })

  describe('tradução de erros', () => {
    const cases: [string, CognitoErrorCode][] = [
      ['NotAuthorizedException', 'InvalidCredentials'],
      ['UserNotFoundException', 'InvalidCredentials'],
      ['UsernameExistsException', 'UserExists'],
      ['UserNotConfirmedException', 'UserNotConfirmed'],
      ['CodeMismatchException', 'CodeMismatch'],
      ['ExpiredCodeException', 'CodeExpired'],
      ['TooManyRequestsException', 'TooManyRequests'],
      ['LimitExceededException', 'TooManyRequests'],
      ['TooManyFailedAttemptsException', 'TooManyRequests'],
      ['InvalidPasswordException', 'InvalidPassword'],
      ['InternalErrorException', 'Unknown'],
      ['AlgoInesperado', 'Unknown']
    ]
    it.each(cases)('%s vira %s', async (awsName, code) => {
      const c = fakeClient()
      c.respond(() => awsError(awsName))
      await expect(build(c).login('a@b.com', 'x')).rejects.toMatchObject({
        name: 'CognitoError',
        code
      })
    })

    it('não vaza a mensagem original do SDK', async () => {
      const c = fakeClient()
      c.respond(() =>
        Object.assign(new Error('Password attempts exceeded for a@b.com'), {
          name: 'NotAuthorizedException'
        })
      )
      const err = await build(c)
        .login('a@b.com', 'x')
        .catch((e) => e)
      expect(err.message).not.toContain('a@b.com')
    })
  })

  describe('listUnconfirmedUsersOlderThan', () => {
    const buildPool = (c: ReturnType<typeof fakeClient>) =>
      new AwsCognitoAdapter({
        client: c,
        clientId: 'cid',
        userPoolId: 'us-east-2_TEST',
        verifier
      })
    const user = (name: string, status: string, daysAgo: number) => ({
      Username: name,
      UserStatus: status,
      UserCreateDate: new Date(Date.now() - daysAgo * 86_400_000),
      Attributes: [
        { Name: 'sub', Value: `sub-${name}` },
        { Name: 'email', Value: `${name}@x.com` }
      ]
    })

    it('filtra por status e idade no cliente, pagina e respeita o limite', async () => {
      const c = fakeClient()
      c.respond((_n, input) =>
        input.PaginationToken
          ? {
              Users: [
                user('c', 'UNCONFIRMED', 20),
                user('d', 'UNCONFIRMED', 30)
              ]
            }
          : {
              Users: [
                user('a', 'UNCONFIRMED', 8),
                user('b', 'CONFIRMED', 40),
                user('n', 'UNCONFIRMED', 1)
              ],
              PaginationToken: 'p2'
            }
      )
      const out = await buildPool(c).listUnconfirmedUsersOlderThan(7, 3)
      expect(out.map((u) => u.sub)).toEqual(['sub-a', 'sub-c', 'sub-d'])
      expect(c.calls[0].name).toBe('ListUsersCommand')
      expect(c.calls[0].input.Filter).toBe(
        'cognito:user_status = "UNCONFIRMED"'
      )
      const limited = await buildPool(c).listUnconfirmedUsersOlderThan(7, 2)
      expect(limited).toHaveLength(2)
    })
  })
})
