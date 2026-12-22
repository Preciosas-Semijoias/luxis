import { BRAND_NAME, brandAccent } from '@/shared/config/brand'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { Inject, Injectable } from '@nestjs/common'
import { EMAIL_SENDER, EmailMessage, EmailSender } from './email/email-sender'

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
 * E-mails transacionais de negócio (nova senha aprovada/negada).
 *
 * O envio em si vem da porta EmailSender (mailersend | ses | log, escolhido
 * por EMAIL_PROVIDER). Sem provedor configurado o serviço fica desligado:
 * nada é enviado e o fluxo manual (copiar o link e mandar pelo WhatsApp)
 * continua funcionando. Falha de envio nunca derruba a operação: os métodos
 * devolvem false.
 */
@Injectable()
export class EmailService {
  constructor(
    @Inject(EMAIL_SENDER) private readonly sender: EmailSender,
    private readonly configService: AppConfigService,
    private readonly logger: CustomLogger
  ) {}

  isEnabled(): boolean {
    return this.sender.isEnabled()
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
      subject: `${BRAND_NAME}: crie sua nova senha`,
      html: `
        <p>${escapeHtml(greeting)}!</p>
        <p>Seu pedido de nova senha foi aprovado. Toque no botão abaixo para criar a nova senha:</p>
        <p><a href="${link}" style="display:inline-block;padding:12px 20px;background:${brandAccent(BRAND_NAME)};color:#fff;border-radius:8px;text-decoration:none">Criar nova senha</a></p>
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
      subject: `${BRAND_NAME}: pedido de nova senha não aprovado`,
      html: `
        <p>${escapeHtml(greeting)}!</p>
        <p>Seu pedido de nova senha não foi aprovado. Se foi você quem pediu, fale com a administradora ou faça um novo pedido.</p>
      `,
      text: `${greeting}!\n\nSeu pedido de nova senha não foi aprovado. Se foi você quem pediu, fale com a administradora ou faça um novo pedido.`
    })
  }

  private async send(message: EmailMessage): Promise<boolean> {
    if (!this.isEnabled()) return false
    return this.sender.send(message)
  }
}
