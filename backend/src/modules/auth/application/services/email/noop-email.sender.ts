import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { EmailMessage, EmailSender } from './email-sender'

/** Nenhum provedor configurado: e-mails desligados (o fluxo manual segue valendo). */
export class NoopEmailSender implements EmailSender {
  constructor(logger: CustomLogger) {
    logger.warn(
      'Nenhum provedor de e-mail configurado (EMAIL_PROVIDER ou MAILERSEND_API_KEY): e-mails desligados',
      'EmailService'
    )
  }

  isEnabled(): boolean {
    return false
  }

  async send(_message: EmailMessage): Promise<boolean> {
    return false
  }
}
