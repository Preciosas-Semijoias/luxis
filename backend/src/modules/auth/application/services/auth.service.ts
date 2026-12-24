import { Optional } from '@nestjs/common'
import { AccessAuditService } from '@/shared/infra/audit/access-audit.service'
import {
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  BadRequestException
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { User } from '@/modules/user/domain/entities/user.entity'
import { isCurrentTokenVersion } from '@/shared/infra/auth/jwt/token-version'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { LoginDto } from '@/modules/auth/application/dtos/login.dto'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { Email } from '@/shared/common/value-object/email.vo'
import { Password } from '@/modules/user/domain/value-objects/password.vo'
import { EmailService } from '@/modules/auth/application/services/email.service'
import { VerifyDto } from '@/modules/auth/application/dtos/verify.dto'
import { PasswordResetRequestRepository } from '@/modules/auth/domain/repositories/password-reset-request.repository'
import { UUID } from 'crypto'

@Injectable()
export class AuthService {
  constructor(
    @Inject('UserRepository')
    private readonly userRepository: UserRepository,
    private readonly jwtService: JwtService,
    private readonly logger: CustomLogger,
    @Inject('EmailService')
    private readonly emailService: EmailService,
    @Inject('PasswordResetRequestRepository')
    private readonly passwordResetRequestRepository: PasswordResetRequestRepository,
    @Optional() private readonly audit?: AccessAuditService
  ) {}

  /** A conta visada numa tentativa que não entrou. */
  private loginFailed(user?: User) {
    void this.audit?.record(
      user
        ? {
            action: 'auth.login_failed',
            actorType: 'ANONYMOUS',
            actorId: user.id,
            actorName: `${user.name.getValue()} ${user.surname.getValue()}`
          }
        : { action: 'auth.login_failed' }
    )
  }

  private signedIn(
    user: User,
    action: 'auth.login' | 'auth.logout' | 'auth.password_changed'
  ) {
    void this.audit?.record({
      action,
      actorType: 'USER',
      actorId: user.id,
      actorName: `${user.name.getValue()} ${user.surname.getValue()}`,
      actorRole: user.role
    })
  }

  /** Devolve o token da sessão atual: todos os anteriores deixam de valer. */
  async changePassword(
    userId: UUID,
    currentPassword: string,
    newPassword: string
  ): Promise<{ accessToken: string }> {
    const user = await this.userRepository.findById(userId)
    if (!user) {
      this.logger.error(
        `User not found for change password: ${userId}`,
        'AuthService'
      )
      throw new NotFoundException('User not found')
    }

    // 400, e não 401: a sessão continua válida, só o campo está errado.
    if (!(await user.passwordHash.matches(new Password(currentPassword)))) {
      this.logger.warn(`Wrong current password: ${user.id}`, 'AuthService')
      void this.audit?.record({
        action: 'auth.wrong_password',
        actorType: 'USER',
        actorId: user.id
      })
      throw new BadRequestException('Senha atual incorreta.')
    }

    user.passwordHash = await PasswordHash.generate(new Password(newPassword))
    await this.userRepository.update(user)
    user.tokenVersion = await this.userRepository.bumpTokenVersion(user.id)
    await this.passwordResetRequestRepository.closeOpenByUserId(user.id)
    this.signedIn(user, 'auth.password_changed')

    this.logger.log(
      `Password changed successfully for user: ${user.id}`,
      'AuthService'
    )
    return { accessToken: this.signAccessToken(user) }
  }

  /** Encerra no servidor: um token copiado não sobrevive ao logout. */
  async logout(token?: string | null): Promise<void> {
    if (!token) return
    let payload: { sub?: UUID; ver?: number }
    try {
      payload = this.jwtService.verify(token)
    } catch {
      return
    }
    const user = payload.sub
      ? await this.userRepository.findById(payload.sub)
      : null
    // Token já revogado não derruba a sessão aberta depois.
    if (user && isCurrentTokenVersion(payload, user)) {
      await this.userRepository.bumpTokenVersion(user.id)
      this.signedIn(user, 'auth.logout')
    }
  }

  async login(dto: LoginDto): Promise<{ accessToken: string }> {
    const email = new Email(dto.email)
    const user = await this.userRepository.findByEmail(email)

    const password = new Password(dto.password)

    if (!user) {
      // Mesmo custo de uma senha errada: o tempo não revela quem tem conta.
      await PasswordHash.generate(password)
      this.logger.warn('Invalid credentials - unknown e-mail', 'AuthService')
      this.loginFailed()
      throw new UnauthorizedException('E-mail ou senha incorretos.')
    }

    if (!(await user.passwordHash.matches(password))) {
      this.logger.warn(`Invalid credentials - user: ${user.id}`, 'AuthService')
      this.loginFailed(user)
      throw new UnauthorizedException('E-mail ou senha incorretos.')
    }

    if (user.status !== UserStatus.ACTIVE) {
      this.logger.warn(`User is inactive: ${user.id}`, 'AuthService')
      this.loginFailed(user)
      throw new UnauthorizedException(
        'Seu acesso está desativado. Fale com a administração.'
      )
    }

    if (user.passwordHash.needsRehash()) {
      user.passwordHash = await PasswordHash.generate(password)
      await this.userRepository.update(user)
    }

    this.signedIn(user, 'auth.login')
    return { accessToken: this.signAccessToken(user) }
  }

  private signAccessToken(user: User): string {
    return this.jwtService.sign({
      sub: user.id,
      email: user.email.getValue(),
      role: user.role,
      status: user.status,
      name: `${user.name.getValue()} ${user.surname.getValue()}`,
      ver: user.tokenVersion
    })
  }

  /**
   * @deprecated This method is no longer used. Password reset now uses manual approval flow.
   * See RequestPasswordResetUseCase for the current implementation.
   */
  async forgotPassword(email: Email): Promise<void> {
    const user = await this.userRepository.findByEmail(email)
    if (!user) {
      this.logger.warn(
        'Attempt to reset password for non-existent email',
        'AuthService'
      )
      return // We don't reveal if the email exists or not for security reasons
    }

    if (user.status !== UserStatus.ACTIVE) {
      this.logger.warn(
        `Attempt to reset password for inactive user: ${user.id}`,
        'AuthService'
      )
      return
    }

    // NOTE: Email sending removed - password reset now requires manual admin approval
    // await this.emailService.sendResetPasswordLink(email)
    this.logger.log(
      `Password reset request created for ${user.id} - awaiting admin approval`,
      'AuthService'
    )
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    try {
      const payload = this.jwtService.verify(token)

      if (payload.type !== 'password_reset') {
        throw new BadRequestException('Link inválido. Peça um novo.')
      }

      const user = await this.userRepository.findById(payload.sub)
      if (!user) {
        throw new NotFoundException('User not found')
      }

      const password = new Password(newPassword)
      const passwordHash = await PasswordHash.generate(password)

      user.passwordHash = passwordHash
      await this.userRepository.update(user)
      await this.userRepository.bumpTokenVersion(user.id)

      this.logger.log(
        `Password reset successful for user: ${user.id}`,
        'AuthService'
      )
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error'

      this.logger.error(
        `Error resetting password: ${errorMessage}`,
        'AuthService'
      )
      throw new BadRequestException('Link inválido ou vencido. Peça um novo.')
    }
  }

  async verifyToken(token: string): Promise<VerifyDto> {
    try {
      const payload = this.jwtService.verify(token)
      const user = await this.userRepository.findById(payload.sub)
      if (!user) {
        throw new NotFoundException('User not found')
      }

      if (user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException(
          'Seu acesso está desativado. Fale com a administração.'
        )
      }

      if (!isCurrentTokenVersion(payload, user)) {
        throw new UnauthorizedException('Sessão inválida. Entre novamente.')
      }

      return {
        valid: true,
        user: {
          id: user.id,
          email: user.email.getValue(),
          role: user.role,
          status: user.status,
          name: `${user.name.getValue()} ${user.surname.getValue()}`
        }
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error'

      this.logger.error(
        `Token verification failed: ${errorMessage}`,
        'AuthService'
      )
      throw new UnauthorizedException('Sessão inválida. Entre novamente.')
    }
  }
}
