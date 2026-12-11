import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { EmailMessage, EmailSender, maskEmail } from './email-sender'

/** Não envia nada: só registra assunto e destinatário mascarado (teste/CI). */
export class LogEmailSender implements EmailSender {
  constructor(private readonly logger: CustomLogger) {}

  isEnabled(): boolean {
    return true
  }

  async send(message: EmailMessage): Promise<boolean> {
    this.logger.log(
      `E-mail "${message.subject}" para ${maskEmail(message.to)} (provedor log, não enviado)`,
      'EmailService'
    )
    return true
  }
}
