import { Optional } from '@nestjs/common'
import { AccessAuditService } from '@/shared/infra/audit/access-audit.service'
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException
} from '@nestjs/common'
import { EmailService } from '@/modules/auth/application/services/email.service'
import { PasswordResetRequestRepository } from '@/modules/auth/domain/repositories/password-reset-request.repository'
import { PasswordResetRequestStatus } from '@/modules/auth/domain/enums/password-reset-request-status.enum'
import { CustomLogger } from '@/shared/infra/logging/logger.service'

@Injectable()
export class ApprovePasswordResetRequestUseCase {
  constructor(
    @Inject('PasswordResetRequestRepository')
    private readonly passwordResetRequestRepository: PasswordResetRequestRepository,
    @Inject('EmailService')
    private readonly emailService: EmailService,
    private readonly logger: CustomLogger,
    @Optional() private readonly audit?: AccessAuditService
  ) {}

  /** Devolve se a pessoa foi avisada por e-mail. */
  async execute(id: string): Promise<{ emailSent: boolean }> {
    const request = await this.passwordResetRequestRepository.findById(id)

    if (!request) {
      throw new NotFoundException('Password reset request not found')
    }

    if (request.status !== PasswordResetRequestStatus.PENDING) {
      throw new BadRequestException(
        'Só dá para mudar pedidos de nova senha pendentes.'
      )
    }

    request.status = PasswordResetRequestStatus.APPROVED
    request.approvedAt = new Date()

    await this.passwordResetRequestRepository.update(request)
    void this.audit?.record({ action: 'auth.reset_approved' })

    const emailSent = await this.emailService.sendPasswordResetApproved({
      email: request.email.getValue(),
      name: request.username,
      token: request.token
    })

    this.logger.log(
      `Password reset request ${id} approved (email: ${emailSent})`,
      'ApprovePasswordResetRequestUseCase'
    )

    return { emailSent }
  }
}
