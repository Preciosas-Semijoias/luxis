import { AppConfigService } from '@/shared/config/app-config.service'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { Injectable } from '@nestjs/common'
import { MailerSend, EmailParams, Sender, Recipient } from 'mailersend'

type Message = {
  to: string
  name?: string
  subject: string
  html: string
  text: string
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c])

/**
 * Envio de e-mails transacionais (MailerSend).
 *
 * Sem MAILERSEND_API_KEY o serviço fica desligado: nada é enviado e o fluxo
 * manual (copiar o link e mandar pelo WhatsApp) continua funcionando.
 * Com MAILERSEND_API_URL o envio vai para essa base (em dev, o MailerSend
 * simulado em dev/mock-services, que entrega no Mailpit).
 * Falha de envio nunca derruba a operação: os métodos devolvem false.
 */
@Injectable()
export class EmailService {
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

  /** Link para criar a nova senha (mesmo formato do botão "Copiar link" da admin). */
  buildResetLink(token: string): string | undefined {
    const base = this.configService.getEmailResetPasswordUrl()
    if (!base) return undefined
    return `${base.replace(/\/+$/, '')}/${encodeURIComponent(token)}`
  }

  /** Avisa que o pedido de nova senha foi aprovado, com o link. */
  async sendPasswordResetApproved(params: {
    email: string
    name: string
    token: string
  }): Promise<boolean> {
    if (!this.isEnabled()) return false
    const link = this.buildResetLink(params.token)
    if (!link) {
      this.logger.warn(
        'EMAIL_RESET_PASSWORD_URL não configurada: link não enviado por e-mail',
        'EmailService'
      )
      return false
    }
    const greeting = params.name ? `Olá, ${params.name}` : 'Olá'
    return this.send({
      to: params.email,
      name: params.name,
      subject: 'Preciosas Semijoias: crie sua nova senha',
      html: `
        <p>${escapeHtml(greeting)}!</p>
        <p>Seu pedido de nova senha foi aprovado. Toque no botão abaixo para criar a nova senha:</p>
        <p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#a21caf;color:#fff;border-radius:8px;text-decoration:none">Criar nova senha</a></p>
        <p>Se o botão não abrir, copie este endereço no navegador:<br>${link}</p>
        <p>O link serve para uma troca de senha. Se você não pediu, ignore este e-mail.</p>
      `,
      text: `${greeting}!\n\nSeu pedido de nova senha foi aprovado. Abra o link para criar a nova senha:\n${link}\n\nO link serve para uma troca de senha. Se você não pediu, ignore este e-mail.`
    })
  }

  /** Avisa que o pedido de nova senha foi negado. */
  async sendPasswordResetRejected(params: {
    email: string
    name: string
  }): Promise<boolean> {
    const greeting = params.name ? `Olá, ${params.name}` : 'Olá'
    return this.send({
      to: params.email,
      name: params.name,
      subject: 'Preciosas Semijoias: pedido de nova senha não aprovado',
      html: `
        <p>${escapeHtml(greeting)}!</p>
        <p>Seu pedido de nova senha não foi aprovado. Se foi você quem pediu, fale com a administradora ou faça um novo pedido.</p>
      `,
      text: `${greeting}!\n\nSeu pedido de nova senha não foi aprovado. Se foi você quem pediu, fale com a administradora ou faça um novo pedido.`
    })
  }

  private async send(message: Message): Promise<boolean> {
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
