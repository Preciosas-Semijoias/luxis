import { EmailService } from '@/modules/auth/application/services/email.service'
import { maskEmail } from '@/modules/auth/application/services/email/email-sender'
import { createEmailSender } from '@/modules/auth/application/services/email/email-sender.factory'
import { LogEmailSender } from '@/modules/auth/application/services/email/log-email.sender'
import { MailerSendEmailSender } from '@/modules/auth/application/services/email/mailersend-email.sender'
import { NoopEmailSender } from '@/modules/auth/application/services/email/noop-email.sender'
import { SesEmailSender } from '@/modules/auth/application/services/email/ses-email.sender'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CustomLogger } from '@/shared/infra/logging/logger.service'
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2'

const makeLogger = () =>
  ({ log: jest.fn(), warn: jest.fn(), error: jest.fn() }) as unknown as {
    log: jest.Mock
    warn: jest.Mock
    error: jest.Mock
  }

const makeConfig = (env: Record<string, string | undefined>) =>
  ({
    getEmailProvider: () => env.EMAIL_PROVIDER,
    getMailersendApiKey: () => env.MAILERSEND_API_KEY,
    getMailersendApiUrl: () => env.MAILERSEND_API_URL,
    getEmailFrom: () => env.EMAIL_FROM,
    getSesConfigurationSet: () => env.SES_CONFIGURATION_SET,
    getAwsRegion: () => env.AWS_REGION ?? 'us-east-2',
    getEmailResetPasswordUrl: () => env.EMAIL_RESET_PASSWORD_URL
  }) as unknown as AppConfigService

const message = {
  to: 'ana.silva@exemplo.test',
  name: 'Ana',
  subject: 'Assunto de teste',
  html: '<p>oi</p>',
  text: 'oi'
}

describe('createEmailSender (seleção do adaptador)', () => {
  it('EMAIL_PROVIDER=ses usa o SES', () => {
    const sender = createEmailSender(
      makeConfig({ EMAIL_PROVIDER: 'ses' }),
      makeLogger() as unknown as CustomLogger
    )
    expect(sender).toBeInstanceOf(SesEmailSender)
  })

  it('EMAIL_PROVIDER=log usa o adaptador de log', () => {
    const sender = createEmailSender(
      makeConfig({ EMAIL_PROVIDER: 'log' }),
      makeLogger() as unknown as CustomLogger
    )
    expect(sender).toBeInstanceOf(LogEmailSender)
    expect(sender.isEnabled()).toBe(true)
  })

  it('sem EMAIL_PROVIDER e com MAILERSEND_API_KEY mantém o MailerSend', () => {
    const sender = createEmailSender(
      makeConfig({ MAILERSEND_API_KEY: 'k' }),
      makeLogger() as unknown as CustomLogger
    )
    expect(sender).toBeInstanceOf(MailerSendEmailSender)
    expect(sender.isEnabled()).toBe(true)
  })

  it('EMAIL_PROVIDER=mailersend explícito usa o MailerSend', () => {
    const sender = createEmailSender(
      makeConfig({ EMAIL_PROVIDER: 'mailersend', MAILERSEND_API_KEY: 'k' }),
      makeLogger() as unknown as CustomLogger
    )
    expect(sender).toBeInstanceOf(MailerSendEmailSender)
  })

  it('nada configurado: desligado e com aviso no log', () => {
    const logger = makeLogger()
    const sender = createEmailSender(
      makeConfig({}),
      logger as unknown as CustomLogger
    )
    expect(sender).toBeInstanceOf(NoopEmailSender)
    expect(sender.isEnabled()).toBe(false)
    expect(logger.warn).toHaveBeenCalled()
  })
})

describe('SesEmailSender', () => {
  const makeClient = (impl: () => Promise<unknown>) => {
    const send = jest.fn((_command: unknown) => impl())
    return { client: { send } as unknown as SESv2Client, send }
  }

  it('monta o comando com From/To/Subject/Html/Text e configuration set', async () => {
    const { client, send } = makeClient(async () => ({ MessageId: 'x' }))
    const sender = new SesEmailSender(
      makeConfig({
        EMAIL_FROM: 'nao-responda@exemplo.test',
        SES_CONFIGURATION_SET: 'conjunto-teste'
      }),
      makeLogger() as unknown as CustomLogger,
      client
    )

    await expect(sender.send(message)).resolves.toBe(true)

    const command = send.mock.calls[0][0] as unknown as SendEmailCommand
    expect(command).toBeInstanceOf(SendEmailCommand)
    expect(command.input.FromEmailAddress).toBe(
      'Preciosas Semijoias <nao-responda@exemplo.test>'
    )
    expect(command.input.Destination?.ToAddresses).toEqual([message.to])
    expect(command.input.ConfigurationSetName).toBe('conjunto-teste')
    const simple = command.input.Content?.Simple
    expect(simple?.Subject?.Data).toBe(message.subject)
    expect(simple?.Body?.Html?.Data).toBe(message.html)
    expect(simple?.Body?.Text?.Data).toBe(message.text)
  })

  it('omite o configuration set quando não configurado', async () => {
    const { client, send } = makeClient(async () => ({}))
    const sender = new SesEmailSender(
      makeConfig({ EMAIL_FROM: 'a@exemplo.test' }),
      makeLogger() as unknown as CustomLogger,
      client
    )
    await sender.send(message)
    const command = send.mock.calls[0][0] as unknown as SendEmailCommand
    expect(command.input.ConfigurationSetName).toBeUndefined()
  })

  it('erro do SDK devolve false e o log não traz o e-mail em claro', async () => {
    const logger = makeLogger()
    const { client } = makeClient(async () => {
      const err = new Error(`Email address not verified ${message.to}`)
      err.name = 'MessageRejected'
      throw err
    })
    const sender = new SesEmailSender(
      makeConfig({ EMAIL_FROM: 'a@exemplo.test' }),
      logger as unknown as CustomLogger,
      client
    )

    await expect(sender.send(message)).resolves.toBe(false)

    const logged = JSON.stringify([
      ...logger.warn.mock.calls,
      ...logger.error.mock.calls,
      ...logger.log.mock.calls
    ])
    expect(logger.warn).toHaveBeenCalled()
    expect(logged).not.toContain(message.to)
    expect(logged).toContain('a***@exemplo.test')
  })
})

describe('LogEmailSender', () => {
  it('não envia, registra assunto e destinatário mascarado', async () => {
    const logger = makeLogger()
    const sender = new LogEmailSender(logger as unknown as CustomLogger)

    await expect(sender.send(message)).resolves.toBe(true)

    const logged = JSON.stringify(logger.log.mock.calls)
    expect(logged).toContain(message.subject)
    expect(logged).toContain('a***@exemplo.test')
    expect(logged).not.toContain(message.to)
  })
})

describe('maskEmail', () => {
  it('mantém a primeira letra e o domínio', () => {
    expect(maskEmail('ana@preciosas.dev')).toBe('a***@preciosas.dev')
  })
  it('endereço inválido vira ***', () => {
    expect(maskEmail('semarroba')).toBe('***')
  })
})

describe('EmailService com adaptador que falha', () => {
  it('devolve false quando o sender devolve false', async () => {
    const sender = {
      isEnabled: () => true,
      send: jest.fn().mockResolvedValue(false)
    }
    const service = new EmailService(
      sender,
      makeConfig({ EMAIL_RESET_PASSWORD_URL: 'https://app.test/reset' }),
      makeLogger() as unknown as CustomLogger
    )
    await expect(
      service.sendPasswordResetRejected({ email: 'a@b.test', name: 'Ana' })
    ).resolves.toBe(false)
    await expect(
      service.sendPasswordResetApproved({
        email: 'a@b.test',
        name: 'Ana',
        token: 't'
      })
    ).resolves.toBe(false)
    expect(sender.send).toHaveBeenCalledTimes(2)
  })
})
