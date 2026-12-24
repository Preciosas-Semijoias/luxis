import {
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  ConfirmForgotPasswordCommand,
  ConfirmSignUpCommand,
  ForgotPasswordCommand,
  GlobalSignOutCommand,
  InitiateAuthCommand,
  ListUsersCommand,
  ResendConfirmationCodeCommand,
  RevokeTokenCommand,
  SignUpCommand
} from '@aws-sdk/client-cognito-identity-provider'
import { CognitoJwtVerifier } from '@/shared/infra/cognito/cognito-jwt-verifier'
import {
  CognitoError,
  translateAwsError
} from '@/shared/infra/cognito/cognito.errors'
import {
  CognitoPort,
  CognitoTokens,
  CognitoUser,
  VerifiedAccessToken
} from '@/shared/infra/cognito/cognito.port'
import { computeSecretHash } from '@/shared/infra/cognito/secret-hash'

/** O mínimo do cliente do SDK que o adaptador usa (permite simular nos testes). */
export interface CognitoSdkClient {
  send(command: any): Promise<any>
}

export interface AwsCognitoAdapterOptions {
  client: CognitoSdkClient
  clientId: string
  /** Se existir, todo pedido que aceita SECRET_HASH o leva. */
  clientSecret?: string
  /** Necessário só para as operações admin. */
  userPoolId?: string
  /** Só cognito-local, que não grava `email_verified` ao confirmar o cadastro. */
  assumeVerifiedWhenAbsent?: boolean
  verifier: Pick<CognitoJwtVerifier, 'verify'>
}

interface SdkAttribute {
  Name?: string
  Value?: string
}

/** Adaptador do Cognito (AWS ou cognito-local) sobre o SDK v3. */
export class AwsCognitoAdapter implements CognitoPort {
  constructor(private readonly options: AwsCognitoAdapterOptions) {}

  async signUp(email: string, password: string) {
    const out = await this.call(
      new SignUpCommand({
        ClientId: this.options.clientId,
        Username: email,
        Password: password,
        UserAttributes: [{ Name: 'email', Value: email }],
        ...this.secretHash(email)
      })
    )
    return { userSub: out.UserSub as string, confirmed: !!out.UserConfirmed }
  }

  async confirmSignUp(email: string, code: string): Promise<void> {
    await this.call(
      new ConfirmSignUpCommand({
        ClientId: this.options.clientId,
        Username: email,
        ConfirmationCode: code,
        ...this.secretHash(email)
      })
    )
  }

  async resendCode(email: string): Promise<void> {
    await this.call(
      new ResendConfirmationCodeCommand({
        ClientId: this.options.clientId,
        Username: email,
        ...this.secretHash(email)
      })
    )
  }

  async login(email: string, password: string): Promise<CognitoTokens> {
    const out = await this.call(
      new InitiateAuthCommand({
        ClientId: this.options.clientId,
        AuthFlow: 'USER_PASSWORD_AUTH',
        AuthParameters: {
          USERNAME: email,
          PASSWORD: password,
          ...this.secretHashParam(email)
        }
      })
    )
    return this.tokensFrom(out)
  }

  async refresh(
    refreshToken: string,
    username: string
  ): Promise<CognitoTokens> {
    const out = await this.call(
      new InitiateAuthCommand({
        ClientId: this.options.clientId,
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        AuthParameters: {
          REFRESH_TOKEN: refreshToken,
          ...this.secretHashParam(username)
        }
      })
    )
    return this.tokensFrom(out, refreshToken)
  }

  async revokeToken(refreshToken: string): Promise<void> {
    await this.call(
      new RevokeTokenCommand({
        Token: refreshToken,
        ClientId: this.options.clientId,
        ClientSecret: this.options.clientSecret
      })
    )
  }

  async globalSignOut(accessToken: string): Promise<void> {
    await this.call(new GlobalSignOutCommand({ AccessToken: accessToken }))
  }

  async forgotPassword(email: string): Promise<void> {
    await this.call(
      new ForgotPasswordCommand({
        ClientId: this.options.clientId,
        Username: email,
        ...this.secretHash(email)
      })
    )
  }

  async confirmForgotPassword(
    email: string,
    code: string,
    newPassword: string
  ): Promise<void> {
    await this.call(
      new ConfirmForgotPasswordCommand({
        ClientId: this.options.clientId,
        Username: email,
        ConfirmationCode: code,
        Password: newPassword,
        ...this.secretHash(email)
      })
    )
  }

  async adminDeleteUser(sub: string): Promise<void> {
    await this.call(
      new AdminDeleteUserCommand({ UserPoolId: this.poolId(), Username: sub })
    )
  }

  async adminGetUserBySub(sub: string): Promise<CognitoUser | null> {
    const command = new AdminGetUserCommand({
      UserPoolId: this.poolId(),
      Username: sub
    })
    try {
      const out = await this.options.client.send(command)
      return this.userFrom(out.UserAttributes, out.UserStatus, out.Username)
    } catch (error) {
      // Olha o nome original: só "usuário inexistente" vira null (o resto sobe traduzido).
      if ((error as { name?: string })?.name === 'UserNotFoundException') {
        return null
      }
      throw translateAwsError(error)
    }
  }

  async adminGetUserByEmail(email: string): Promise<CognitoUser | null> {
    // O filtro do ListUsers é uma string: aspas e barras no e-mail o quebrariam.
    if (/["\\]/.test(email)) return null
    const out = await this.call(
      new ListUsersCommand({
        UserPoolId: this.poolId(),
        Filter: `email = "${email}"`,
        Limit: 1
      })
    )
    const user = out.Users?.[0]
    if (!user) return null
    return this.userFrom(user.Attributes, user.UserStatus, user.Username)
  }

  async listUnconfirmedUsersOlderThan(
    days: number,
    limit = 100
  ): Promise<CognitoUser[]> {
    const cutoff = Date.now() - days * 86_400_000
    const found: CognitoUser[] = []
    let token: string | undefined
    // Teto de páginas: a rotina nunca fica presa num pool enorme.
    for (let page = 0; page < 20 && found.length < limit; page++) {
      const out = await this.call(
        new ListUsersCommand({
          UserPoolId: this.poolId(),
          Filter: 'cognito:user_status = "UNCONFIRMED"',
          Limit: 60,
          PaginationToken: token
        })
      )
      for (const u of out.Users ?? []) {
        // Confere de novo no cliente: o cognito-local pode ignorar o filtro.
        const created = u.UserCreateDate ? new Date(u.UserCreateDate) : null
        if (
          u.UserStatus === 'UNCONFIRMED' &&
          created &&
          created.getTime() < cutoff &&
          found.length < limit
        ) {
          found.push({
            ...this.userFrom(u.Attributes, u.UserStatus, u.Username),
            createdAt: created
          })
        }
      }
      token = out.PaginationToken
      if (!token) break
    }
    return found
  }

  verifyAccessToken(jwt: string): Promise<VerifiedAccessToken> {
    return this.options.verifier.verify(jwt)
  }

  // --- internos ---

  private async call(command: any): Promise<any> {
    try {
      return await this.options.client.send(command)
    } catch (error) {
      throw translateAwsError(error)
    }
  }

  private poolId(): string {
    if (!this.options.userPoolId) {
      throw new CognitoError('Unknown', 'COGNITO_USER_POOL_ID ausente')
    }
    return this.options.userPoolId
  }

  private secretHashParam(username: string): { SECRET_HASH?: string } {
    const { clientId, clientSecret } = this.options
    return clientSecret
      ? { SECRET_HASH: computeSecretHash(username, clientId, clientSecret) }
      : {}
  }

  private secretHash(username: string): { SecretHash?: string } {
    const { SECRET_HASH } = this.secretHashParam(username)
    return SECRET_HASH ? { SecretHash: SECRET_HASH } : {}
  }

  private tokensFrom(out: any, fallbackRefresh?: string): CognitoTokens {
    const result = out?.AuthenticationResult
    // Desafios (ex.: NEW_PASSWORD_REQUIRED) não fazem parte do fluxo de cliente.
    if (!result?.AccessToken) throw new CognitoError('Unknown', 'sem tokens')
    const refreshToken = result.RefreshToken ?? fallbackRefresh
    if (!refreshToken) throw new CognitoError('Unknown', 'sem refresh token')
    return {
      accessToken: result.AccessToken,
      idToken: result.IdToken,
      refreshToken,
      expiresIn: result.ExpiresIn ?? 3600
    }
  }

  private userFrom(
    attributes: SdkAttribute[] | undefined,
    status: string | undefined,
    username: string | undefined
  ): CognitoUser {
    const get = (name: string) =>
      attributes?.find((a) => a.Name === name)?.Value
    return {
      sub: get('sub') ?? (username as string),
      email: get('email'),
      emailVerified:
        get('email_verified') === undefined
          ? !!this.options.assumeVerifiedWhenAbsent && status === 'CONFIRMED'
          : get('email_verified') === 'true',
      confirmed: status === 'CONFIRMED'
    }
  }
}
