export const COGNITO_PORT = 'CognitoPort'

export interface CognitoTokens {
  accessToken: string
  idToken?: string
  refreshToken: string
  /** Validade do access token, em segundos. */
  expiresIn: number
}

export interface CognitoUser {
  sub: string
  email?: string
  /** `email_verified`: a conta comprovou posse do e-mail atual. */
  emailVerified: boolean
  confirmed: boolean
  /** Data de criação da conta (preenchida nas listagens). */
  createdAt?: Date
}

export interface VerifiedAccessToken {
  sub: string
  email?: string
}

/**
 * Porta do Cognito. Todos os métodos lançam `CognitoError` (ver cognito.errors).
 * O e-mail é o Username do pool.
 */
export interface CognitoPort {
  signUp(
    email: string,
    password: string
  ): Promise<{ userSub: string; confirmed: boolean }>
  confirmSignUp(email: string, code: string): Promise<void>
  resendCode(email: string): Promise<void>
  login(email: string, password: string): Promise<CognitoTokens>
  /**
   * `username` entra no SECRET_HASH: o Cognito exige o Username canônico do
   * usuário no refresh (o `sub`, que é o `username` do access token).
   */
  refresh(refreshToken: string, username: string): Promise<CognitoTokens>
  revokeToken(refreshToken: string): Promise<void>
  globalSignOut(accessToken: string): Promise<void>
  forgotPassword(email: string): Promise<void>
  confirmForgotPassword(
    email: string,
    code: string,
    newPassword: string
  ): Promise<void>
  adminDeleteUser(sub: string): Promise<void>
  adminGetUserBySub(sub: string): Promise<CognitoUser | null>
  adminGetUserByEmail(email: string): Promise<CognitoUser | null>
  /**
   * Contas NÃO confirmadas criadas há mais de `days` dias (rotina de retenção).
   * `limit` (padrão 100) limita o lote.
   */
  listUnconfirmedUsersOlderThan(
    days: number,
    limit?: number
  ): Promise<CognitoUser[]>
  /** Valida o access token (assinatura, issuer, token_use, client_id, exp). */
  verifyAccessToken(jwt: string): Promise<VerifiedAccessToken>
}
