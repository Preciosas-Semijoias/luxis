import { AppConfigService } from '@/shared/config/app-config.service'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { EmailSender } from './email-sender'
import { LogEmailSender } from './log-email.sender'
import { MailerSendEmailSender } from './mailersend-email.sender'
import { NoopEmailSender } from './noop-email.sender'
import { SesEmailSender } from './ses-email.sender'

/**
 * Escolhe o adaptador por EMAIL_PROVIDER. Sem EMAIL_PROVIDER, mantém o
 * comportamento anterior: MailerSend se houver MAILERSEND_API_KEY, senão desligado.
 */
export function createEmailSender(
  config: AppConfigService,
  logger: CustomLogger
): EmailSender {
  const provider =
    config.getEmailProvider() ??
    (config.getMailersendApiKey() ? 'mailersend' : undefined)

  switch (provider) {
    case 'ses':
      return new SesEmailSender(config, logger)
    case 'log':
      return new LogEmailSender(logger)
    case 'mailersend':
      return new MailerSendEmailSender(config, logger)
    default:
      return new NoopEmailSender(logger)
  }
}
