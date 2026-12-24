import { createHmac, timingSafeEqual } from 'node:crypto'
import { CognitoError } from '@/shared/infra/cognito/cognito.errors'
import {
  CognitoPort,
  CognitoTokens,
  CognitoUser,
  VerifiedAccessToken
} from '@/shared/infra/cognito/cognito.port'

/** Código de confirmação que o fake aceita em todo fluxo. */
export const FAKE_CODE = '123456'
/** Código que o fake trata como expirado (para testar o caminho de erro). */
export const FAKE_EXPIRED_CODE = '000001'

const FAKE_SECRET = 'preciosas-fake-cognito-nao-e-segredo'
const FAKE_CLIENT_ID = 'fake-client'
const ACCESS_TTL_SEC = 3600

interface FakeUser {
  sub: string
  email: string
  password: string
  confirmed: boolean
  createdAt: Date
}

const b64u = (input: Buffer | string) =>
  Buffer.from(input).toString('base64url')

/**
 * Cognito em memória para testes e dev sem pool. Determinístico: confirmação e
 * redefinição aceitam `123456`; tokens são JWT HS256 verificáveis.
 */
export class FakeCognitoAdapter implements CognitoPort {
  private users = new Map<string, FakeUser>() // por e-mail
  private refreshTokens = new Map<string, string>() // refresh -> sub
  private counter = 0

  async signUp(email: string, password: string) {
    const key = email.toLowerCase()
    if (this.users.has(key)) throw new CognitoError('UserExists')
    this.assertPassword(password)
    this.counter += 1
    const user: FakeUser = {
      sub: `fake-sub-${this.counter}`,
      email,
      password,
      confirmed: false,
      createdAt: new Date()
    }
    this.users.set(key, user)
    return { userSub: user.sub, confirmed: false }
  }

  async confirmSignUp(email: string, code: string): Promise<void> {
    const user = this.users.get(email.toLowerCase())
    if (!user) throw new CognitoError('InvalidCredentials')
    this.assertCode(code)
    user.confirmed = true
  }

  async resendCode(email: string): Promise<void> {
    if (!this.users.has(email.toLowerCase())) {
      throw new CognitoError('InvalidCredentials')
    }
  }

  async login(email: string, password: string): Promise<CognitoTokens> {
    const user = this.users.get(email.toLowerCase())
    if (!user || user.password !== password) {
      throw new CognitoError('InvalidCredentials')
    }
    if (!user.confirmed) throw new CognitoError('UserNotConfirmed')
    return this.tokensFor(user)
  }

  async refresh(
    refreshToken: string,
    _username: string
  ): Promise<CognitoTokens> {
    const sub = this.refreshTokens.get(refreshToken)
    const user = sub && this.findBySub(sub)
    if (!user) throw new CognitoError('InvalidCredentials')
    return {
      ...this.tokensFor(user, refreshToken),
      refreshToken
    }
  }

  async revokeToken(refreshToken: string): Promise<void> {
    this.refreshTokens.delete(refreshToken)
  }

  async globalSignOut(accessToken: string): Promise<void> {
    const { sub } = await this.verifyAccessToken(accessToken)
    for (const [token, owner] of this.refreshTokens) {
      if (owner === sub) this.refreshTokens.delete(token)
    }
  }

  async forgotPassword(email: string): Promise<void> {
    // Sem revelar se a conta existe: nunca lança por e-mail desconhecido.
    void email
  }

  async confirmForgotPassword(
    email: string,
    code: string,
    newPassword: string
  ): Promise<void> {
    const user = this.users.get(email.toLowerCase())
    this.assertCode(code)
    if (!user) throw new CognitoError('CodeMismatch')
    this.assertPassword(newPassword)
    user.password = newPassword
  }

  async adminDeleteUser(sub: string): Promise<void> {
    const user = this.findBySub(sub)
    if (!user) return
    this.users.delete(user.email.toLowerCase())
    for (const [token, owner] of this.refreshTokens) {
      if (owner === sub) this.refreshTokens.delete(token)
    }
  }

  async adminGetUserBySub(sub: string): Promise<CognitoUser | null> {
    const user = this.findBySub(sub)
    return user ? this.toUser(user) : null
  }

  async adminGetUserByEmail(email: string): Promise<CognitoUser | null> {
    const user = this.users.get(email.toLowerCase())
    return user ? this.toUser(user) : null
  }

  async listUnconfirmedUsersOlderThan(
    days: number,
    limit = 100
  ): Promise<CognitoUser[]> {
    const cutoff = Date.now() - days * 86_400_000
    return [...this.users.values()]
      .filter((u) => !u.confirmed && u.createdAt.getTime() < cutoff)
      .slice(0, limit)
      .map((u) => this.toUser(u))
  }

  /** Só para testes: envelhece a conta em `days` dias. */
  backdate(email: string, days: number): void {
    const user = this.users.get(email.toLowerCase())
    if (user) user.createdAt = new Date(Date.now() - days * 86_400_000)
  }

  async verifyAccessToken(jwt: string): Promise<VerifiedAccessToken> {
    const parts = jwt.split('.')
    if (parts.length !== 3) throw new CognitoError('InvalidCredentials')
    const expected = this.sign(`${parts[0]}.${parts[1]}`)
    const given = Buffer.from(parts[2])
    const wanted = Buffer.from(expected)
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
      throw new CognitoError('InvalidCredentials')
    }
    let claims: Record<string, unknown>
    try {
      claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
    } catch {
      throw new CognitoError('InvalidCredentials')
    }
    if (
      claims.token_use !== 'access' ||
      claims.client_id !== FAKE_CLIENT_ID ||
      typeof claims.exp !== 'number' ||
      claims.exp < Math.floor(Date.now() / 1000) ||
      typeof claims.sub !== 'string'
    ) {
      throw new CognitoError('InvalidCredentials')
    }
    return {
      sub: claims.sub,
      email: typeof claims.email === 'string' ? claims.email : undefined
    }
  }

  /** Emite um access token (útil para testes de guard; `ttlSec` negativo = expirado). */
  issueAccessToken(
    sub: string,
    email?: string,
    ttlSec = ACCESS_TTL_SEC
  ): string {
    return this.jwt({ sub, email, token_use: 'access' }, ttlSec)
  }

  // --- internos ---

  private tokensFor(user: FakeUser, existingRefresh?: string): CognitoTokens {
    const refreshToken =
      existingRefresh ?? `fake-refresh-${user.sub}-${++this.counter}`
    this.refreshTokens.set(refreshToken, user.sub)
    return {
      accessToken: this.issueAccessToken(user.sub, user.email),
      idToken: this.jwt(
        { sub: user.sub, email: user.email, token_use: 'id' },
        ACCESS_TTL_SEC
      ),
      refreshToken,
      expiresIn: ACCESS_TTL_SEC
    }
  }

  private jwt(extra: Record<string, unknown>, ttlSec: number): string {
    const now = Math.floor(Date.now() / 1000)
    const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
    const body = b64u(
      JSON.stringify({
        client_id: FAKE_CLIENT_ID,
        iss: 'fake-cognito',
        iat: now,
        exp: now + ttlSec,
        ...extra
      })
    )
    return `${head}.${body}.${this.sign(`${head}.${body}`)}`
  }

  private sign(data: string): string {
    return createHmac('sha256', FAKE_SECRET).update(data).digest('base64url')
  }

  private assertCode(code: string): void {
    if (code === FAKE_EXPIRED_CODE) throw new CognitoError('CodeExpired')
    if (code !== FAKE_CODE) throw new CognitoError('CodeMismatch')
  }

  private assertPassword(password: string): void {
    if (password.length < 8) throw new CognitoError('InvalidPassword')
  }

  private findBySub(sub: string): FakeUser | undefined {
    for (const user of this.users.values()) if (user.sub === sub) return user
    return undefined
  }

  private toUser(user: FakeUser): CognitoUser {
    return {
      sub: user.sub,
      email: user.email,
      emailVerified: user.confirmed,
      confirmed: user.confirmed,
      createdAt: user.createdAt
    }
  }
}
