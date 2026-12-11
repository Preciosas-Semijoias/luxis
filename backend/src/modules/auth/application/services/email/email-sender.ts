/** Mensagem pronta para envio, independente do provedor. */
export type EmailMessage = {
  to: string
  name?: string
  subject: string
  html: string
  text: string
}

/**
 * Porta de envio de e-mail. Os adaptadores (MailerSend, SES, log) implementam
 * esta interface; o EmailService de negócio só conhece a porta.
 * `send` nunca lança: devolve false quando o envio falha.
 */
export interface EmailSender {
  send(message: EmailMessage): Promise<boolean>
  isEnabled(): boolean
}

export const EMAIL_SENDER = Symbol('EMAIL_SENDER')

/** Mascara o endereço para logs sem PII: `ana@preciosas.dev` vira `a***@preciosas.dev`. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  if (at <= 0) return '***'
  return `${email[0]}***${email.slice(at)}`
}
