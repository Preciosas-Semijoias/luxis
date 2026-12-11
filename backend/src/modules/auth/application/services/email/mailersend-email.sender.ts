import { AppConfigService } from '@/shared/config/app-config.service'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { EmailParams, MailerSend, Recipient, Sender } from 'mailersend'
import { EmailMessage, EmailSender } from './email-sender'

/**
 * Adaptador MailerSend. Sem MAILERSEND_API_KEY fica desligado.
 * Com MAILERSEND_API_URL o envio vai para essa base (em dev, o MailerSend
 * simulado em dev/mock-services, que entrega no Mailpit).
 */
export class MailerSendEmailSender implements EmailSender {
  private readonly mailerSend?: MailerSend

  constructor(
    private readonly configService: AppConfigService,
    private readonly logger: CustomLogger
  ) {
    const apiKey = this.configService.getMailersendApiKey()
    if (!apiKey) {
      this.logger.warn(
        'MAILERSEND_API_KEY não configurada: e-mails desligados',
        'EmailService'
      )
      return
    }
    this.mailerSend = new MailerSend({ apiKey })
  }

  isEnabled(): boolean {
    return Boolean(this.configService.getMailersendApiKey())
  }

  async send(message: EmailMessage): Promise<boolean> {
    if (!this.isEnabled()) return false
    const apiKey = this.configService.getMailersendApiKey() as string
    const fromEmail =
      this.configService.getEmailFrom() || 'noreply@preciosas.com.br'

    try {
      const apiUrl = this.configService.getMailersendApiUrl()
      if (apiUrl) {
        await this.sendViaHttp(apiUrl, apiKey, {
          from: { email: fromEmail, name: 'Preciosas Semijoias' },
          to: [{ email: message.to, name: message.name || message.to }],
          subject: message.subject,
          html: message.html,
          text: message.text
        })
      } else {
        const params = new EmailParams()
          .setFrom(new Sender(fromEmail, 'Preciosas Semijoias'))
          .setTo([new Recipient(message.to, message.name)])
          .setSubject(message.subject)
          .setHtml(message.html)
          .setText(message.text)
        await this.mailerSend?.email.send(params)
      }
      this.logger.log(`E-mail "${message.subject}" enviado`, 'EmailService')
      return true
    } catch (error) {
      this.logger.error(
        `Falha ao enviar e-mail "${message.subject}": ${
          error instanceof Error ? error.message : JSON.stringify(error)
        }`,
        undefined,
        'EmailService'
      )
      return false
    }
  }

  // Mesmo contrato da API do MailerSend, mas em outra base URL
  private async sendViaHttp(
    apiUrl: string,
    apiKey: string,
    body: Record<string, unknown>
  ): Promise<void> {
    const res = await fetch(`${apiUrl.replace(/\/$/, '')}/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    })
    if (!res.ok) {
      throw new Error(`Mail API respondeu ${res.status}: ${await res.text()}`)
    }
  }
}
