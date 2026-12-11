import { AppConfigService } from '@/shared/config/app-config.service'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'
import { EmailMessage, EmailSender, maskEmail } from './email-sender'

/**
 * Adaptador Amazon SES (API v2). Credenciais pela cadeia padrão do SDK
 * (papel da tarefa/instância); nenhuma chave no código nem no .env.
 */
export class SesEmailSender implements EmailSender {
  private readonly client: SESv2Client

  constructor(
    private readonly configService: AppConfigService,
    private readonly logger: CustomLogger,
    client?: SESv2Client
  ) {
    this.client =
      client ?? new SESv2Client({ region: this.configService.getAwsRegion() })
  }

  isEnabled(): boolean {
    return true
  }

  async send(message: EmailMessage): Promise<boolean> {
    const fromEmail =
      this.configService.getEmailFrom() || 'noreply@preciosas.com.br'
    const configurationSetName = this.configService.getSesConfigurationSet()

    try {
      await this.client.send(
        new SendEmailCommand({
          FromEmailAddress: `Preciosas Semijoias <${fromEmail}>`,
          Destination: { ToAddresses: [message.to] },
          Content: {
            Simple: {
              Subject: { Data: message.subject, Charset: 'UTF-8' },
              Body: {
                Html: { Data: message.html, Charset: 'UTF-8' },
                Text: { Data: message.text, Charset: 'UTF-8' }
              }
            }
          },
          ...(configurationSetName
            ? { ConfigurationSetName: configurationSetName }
            : {})
        })
      )
      this.logger.log(
        `E-mail "${message.subject}" enviado para ${maskEmail(message.to)}`,
        'EmailService'
      )
      return true
    } catch (error) {
      // A mensagem de erro do SDK pode citar o destinatário: só o nome do erro vai ao log
      const kind = error instanceof Error ? error.name : 'erro desconhecido'
      this.logger.warn(
        `Falha ao enviar e-mail "${message.subject}" para ${maskEmail(message.to)} via SES: ${kind}`,
        'EmailService'
      )
      return false
    }
  }
}
