import { Optional } from '@nestjs/common'
import { AccessAuditService } from '@/shared/infra/audit/access-audit.service'
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException
} from '@nestjs/common'
import { PASSWORD_POLICY_MESSAGE } from '@/modules/customer-auth/application/dtos/customer-auth.dto'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CognitoError } from '@/shared/infra/cognito/cognito.errors'
import { COGNITO_PORT, CognitoPort } from '@/shared/infra/cognito/cognito.port'

export const MSG_SIGN_UP =
  'Se o e-mail puder ser cadastrado, enviamos um código de confirmação.'
export const MSG_FORGOT =
  'Se houver uma conta com este e-mail, enviamos um código para redefinir a senha.'
export const MSG_RESEND =
  'Se houver uma conta aguardando confirmação, enviamos um novo código.'
export const MSG_RESET = 'Senha redefinida. Entre com a nova senha.'

const BAD_CODE = 'Código inválido ou expirado.'
const BAD_LOGIN = 'E-mail ou senha inválidos.'

export interface SessionTokens {
  accessToken: string
  /** Opaco: `<sub>.<refresh token do Cognito>` (o sub entra no SECRET_HASH do refresh). */
  refreshToken: string
  expiresIn: number
}

/**
 * Regras do BFF do Cognito. Princípio: nenhuma resposta (status, corpo ou
 * latência) distingue conta existente de inexistente. Erros do Cognito são
 * traduzidos para respostas genéricas; nada daqui registra e-mail, senha,
 * código ou token.
 */
@Injectable()
export class CustomerAuthService {
  constructor(
    @Inject(COGNITO_PORT) private readonly cognito: CognitoPort,
    private readonly config: AppConfigService,
    @Optional() private readonly audit?: AccessAuditService
  ) {}

  /** 202 sempre que o e-mail for aceitável (existindo ou não a conta). */
  async signUp(email: string, password: string): Promise<void> {
    await this.padded(async () => {
      try {
        await this.cognito.signUp(email, password)
      } catch (error) {
        const code = this.codeOf(error)
        if (code === 'UserExists') {
          // Conta ainda não confirmada: reenvia o código dentro do mesmo envelope
          // (mesma resposta e mesmo piso de latência); qualquer erro é engolido.
          await this.tryResend(email)
          return
        }
        if (code === 'InvalidPassword') {
          throw new BadRequestException(PASSWORD_POLICY_MESSAGE)
        }
        throw this.generic(code)
      }
    })
  }

  async resendCode(email: string): Promise<void> {
    await this.padded(() => this.swallow(() => this.cognito.resendCode(email)))
  }

  async forgotPassword(email: string): Promise<void> {
    await this.padded(async () => {
      try {
        await this.cognito.forgotPassword(email)
      } catch (error) {
        if (this.codeOf(error) === 'TooManyRequests') {
          throw this.generic('TooManyRequests')
        }
        // Conta não confirmada não pode redefinir a senha: reenvia o código de
        // confirmação (sem erro visível, igual a quem não tem conta).
        await this.tryResend(email)
      }
    })
  }

  /** Confirma a conta; com `password`, abre a sessão em seguida. */
  async confirm(
    email: string,
    code: string,
    password?: string
  ): Promise<SessionTokens | null> {
    try {
      await this.cognito.confirmSignUp(email, code)
    } catch (error) {
      throw this.codeFailure(error)
    }
    if (!password) return null
    try {
      return await this.openSession(email, password)
    } catch {
      // A conta já foi confirmada; só a sessão não abriu (o site manda para o login).
      return null
    }
  }

  async login(email: string, password: string): Promise<SessionTokens> {
    try {
      const session = await this.openSession(email, password)
      void this.audit?.record({
        action: 'customer.login',
        actorType: 'CUSTOMER',
        actorId: parseRefresh(session.refreshToken)?.sub
      })
      return session
    } catch (error) {
      void this.audit?.record({ action: 'customer.login_failed' })
      const code = this.codeOf(error)
      if (code === 'TooManyRequests' || code === 'Unknown') {
        throw this.generic(code)
      }
      // Credencial errada, usuário inexistente, conta não confirmada: o mesmo 401.
      throw new UnauthorizedException(BAD_LOGIN)
    }
  }

  async refresh(composite: string | undefined): Promise<SessionTokens> {
    const parsed = parseRefresh(composite)
    if (!parsed) throw new UnauthorizedException('Sessão expirada.')
    try {
      const tokens = await this.cognito.refresh(parsed.token, parsed.sub)
      return {
        accessToken: tokens.accessToken,
        refreshToken: composeRefresh(parsed.sub, tokens.refreshToken),
        expiresIn: tokens.expiresIn
      }
    } catch (error) {
      const code = this.codeOf(error)
      if (code === 'TooManyRequests' || code === 'Unknown') {
        throw this.generic(code)
      }
      throw new UnauthorizedException('Sessão expirada.')
    }
  }

  /** Revoga o refresh; nunca falha (logout é idempotente). */
  async logout(composite: string | undefined): Promise<void> {
    const parsed = parseRefresh(composite)
    if (!parsed) return
    // O `sub` vem do texto do cookie: só vale no histórico depois que o
    // Cognito confere que o token é dele (senão qualquer um forjava a saída).
    const owner = await this.verifiedSub(parsed)
    await this.swallow(() => this.cognito.revokeToken(parsed.token))
    if (owner) {
      void this.audit?.record({
        action: 'customer.logout',
        actorType: 'CUSTOMER',
        actorId: owner
      })
    }
  }

  async resetPassword(
    email: string,
    code: string,
    newPassword: string
  ): Promise<void> {
    try {
      await this.cognito.confirmForgotPassword(email, code, newPassword)
    } catch (error) {
      if (this.codeOf(error) === 'InvalidPassword') {
        throw new BadRequestException(PASSWORD_POLICY_MESSAGE)
      }
      throw this.codeFailure(error)
    }
    void this.audit?.record({ action: 'customer.password_reset' })
  }

  // --- internos ---

  private async verifiedSub(parsed: {
    sub: string
    token: string
  }): Promise<string | null> {
    try {
      const tokens = await this.cognito.refresh(parsed.token, parsed.sub)
      const { sub } = await this.cognito.verifyAccessToken(tokens.accessToken)
      return sub
    } catch {
      return null
    }
  }

  private async openSession(
    email: string,
    password: string
  ): Promise<SessionTokens> {
    const tokens = await this.cognito.login(email, password)
    const { sub } = await this.cognito.verifyAccessToken(tokens.accessToken)
    return {
      accessToken: tokens.accessToken,
      refreshToken: composeRefresh(sub, tokens.refreshToken),
      expiresIn: tokens.expiresIn
    }
  }

  /** Código errado, expirado, usuário inexistente ou já confirmado: o mesmo 400. */
  private codeFailure(error: unknown): HttpException {
    const code = this.codeOf(error)
    if (code === 'TooManyRequests' || code === 'Unknown') {
      return this.generic(code)
    }
    return new BadRequestException(BAD_CODE)
  }

  private generic(code: string): HttpException {
    if (code === 'TooManyRequests') {
      return new HttpException(
        'Muitas tentativas. Tente novamente mais tarde.',
        HttpStatus.TOO_MANY_REQUESTS
      )
    }
    return new ServiceUnavailableException(
      'Serviço temporariamente indisponível. Tente novamente.'
    )
  }

  private codeOf(error: unknown): string {
    return error instanceof CognitoError ? error.code : 'Unknown'
  }

  /** Reenvio de código sem efeito visível: qualquer erro (inclusive excesso de tentativas) é engolido. */
  private async tryResend(email: string): Promise<void> {
    try {
      await this.cognito.resendCode(email)
    } catch {
      // indistinguível de conta inexistente ou já confirmada
    }
  }

  /** Engole qualquer erro, exceto excesso de tentativas (que não depende da conta). */
  private async swallow(fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn()
    } catch (error) {
      if (this.codeOf(error) === 'TooManyRequests') {
        throw this.generic('TooManyRequests')
      }
    }
  }

  /** Piso de latência: a resposta demora o mesmo com ou sem conta. */
  private async padded(fn: () => Promise<void>): Promise<void> {
    const started = Date.now()
    const floor = this.config.getAuthMinResponseMs()
    let failure: unknown
    try {
      await fn()
    } catch (error) {
      failure = error
    }
    const remaining = floor - (Date.now() - started)
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining))
    }
    if (failure) throw failure
  }
}

export function composeRefresh(sub: string, refreshToken: string): string {
  return `${sub}.${refreshToken}`
}

export function parseRefresh(
  composite: string | undefined
): { sub: string; token: string } | null {
  if (!composite || composite.length > 4096) return null
  const index = composite.indexOf('.')
  if (index <= 0 || index === composite.length - 1) return null
  return { sub: composite.slice(0, index), token: composite.slice(index + 1) }
}
