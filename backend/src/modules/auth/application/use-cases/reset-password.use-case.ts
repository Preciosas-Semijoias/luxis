import { Optional } from '@nestjs/common'
import { AccessAuditService } from '@/shared/infra/audit/access-audit.service'
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { UUID } from 'crypto'
import { PasswordResetRequestRepository } from '@/modules/auth/domain/repositories/password-reset-request.repository'
import { PasswordResetRequestStatus } from '@/modules/auth/domain/enums/password-reset-request-status.enum'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { Password } from '@/modules/user/domain/value-objects/password.vo'

/** Prazo do link, contado da aprovação. */
const LINK_TTL_MS = 24 * 60 * 60 * 1000

@Injectable()
export class ResetPasswordUseCase {
  constructor(
    @Inject('PasswordResetRequestRepository')
    private readonly passwordResetRequestRepository: PasswordResetRequestRepository,
    @Inject('UserRepository')
    private readonly userRepository: UserRepository,
    private readonly logger: CustomLogger,
    @Optional() private readonly audit?: AccessAuditService
  ) {}

  async execute(token: string, newPassword: string): Promise<void> {
    const request = await this.passwordResetRequestRepository.findByToken(token)

    if (!request) {
      throw new NotFoundException('Link inválido. Peça um novo.')
    }

    if (request.status !== PasswordResetRequestStatus.APPROVED) {
      throw new BadRequestException(
        'O pedido de nova senha ainda não foi aprovado.'
      )
    }

    if (
      !request.approvedAt ||
      Date.now() - request.approvedAt.getTime() > LINK_TTL_MS
    ) {
      throw new BadRequestException('Link inválido ou vencido. Peça um novo.')
    }

    const user = await this.userRepository.findById(request.userId as UUID)

    if (!user) {
      throw new NotFoundException('User not found')
    }

    const passwordHash = await PasswordHash.generate(new Password(newPassword))
    user.passwordHash = passwordHash

    await this.userRepository.update(user)
    await this.userRepository.bumpTokenVersion(user.id)

    request.status = PasswordResetRequestStatus.COMPLETED
    request.completedAt = new Date()
    await this.passwordResetRequestRepository.update(request)
    await this.passwordResetRequestRepository.closeOpenByUserId(user.id)
    void this.audit?.record({
      action: 'auth.password_reset',
      actorType: 'USER',
      actorId: user.id,
      actorName: `${user.name.getValue()} ${user.surname.getValue()}`,
      actorRole: user.role
    })

    this.logger.log(
      `Password reset completed for user ${user.id}`,
      'ResetPasswordUseCase'
    )
  }
}
