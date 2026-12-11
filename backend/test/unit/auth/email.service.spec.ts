import { createEmailSender } from '@/modules/auth/application/services/email/email-sender.factory'
import { EmailService } from '@/modules/auth/application/services/email.service'
import { AppConfigService } from '@/shared/config/app-config.service'
import { CustomLogger } from '@/shared/infra/logging/logger.service'

const logger = {
  log: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
} as unknown as CustomLogger

const makeService = (env: Record<string, string | undefined>) => {
  const config = {
    getMailersendApiKey: () => env.MAILERSEND_API_KEY,
    getMailersendApiUrl: () => env.MAILERSEND_API_URL,
    getEmailResetPasswordUrl: () => env.EMAIL_RESET_PASSWORD_URL,
    getEmailFrom: () => env.EMAIL_FROM,
    getEmailProvider: () => env.EMAIL_PROVIDER
  } as unknown as AppConfigService
  return new EmailService(createEmailSender(config, logger), config, logger)
}

describe('EmailService', () => {
  const fetchMock = jest.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    fetchMock.mockResolvedValue({ ok: true, text: async () => '' })
    global.fetch = fetchMock as unknown as typeof fetch
  })

  it('fica desligado sem chave e não derruba quem chama', async () => {
    const service = makeService({
      EMAIL_RESET_PASSWORD_URL: 'https://app.test/reset-password'
    })

    expect(service.isEnabled()).toBe(false)
    await expect(
      service.sendPasswordResetApproved({
        email: 'a@b.com',
        name: 'Ana',
        token: 't'
      })
    ).resolves.toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('monta o link no mesmo formato da tela da admin', () => {
    const service = makeService({
      EMAIL_RESET_PASSWORD_URL: 'https://app.test/reset-password/'
    })
    expect(service.buildResetLink('abc-123')).toBe(
      'https://app.test/reset-password/abc-123'
    )
  })

  it('envia o link de nova senha e escapa o nome no HTML', async () => {
    const service = makeService({
      MAILERSEND_API_KEY: 'key',
      MAILERSEND_API_URL: 'http://mocks/mailersend/v1',
      EMAIL_RESET_PASSWORD_URL: 'https://app.test/reset-password',
      EMAIL_FROM: 'nao-responda@preciosas.dev'
    })

    const sent = await service.sendPasswordResetApproved({
      email: 'ana@preciosas.dev',
      name: 'Ana <b>',
      token: 'tok'
    })

    expect(sent).toBe(true)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://mocks/mailersend/v1/email')
    const body = JSON.parse(init.body)
    expect(body.to).toEqual([{ email: 'ana@preciosas.dev', name: 'Ana <b>' }])
    expect(body.html).toContain('https://app.test/reset-password/tok')
    expect(body.html).toContain('Ana &lt;b&gt;')
    expect(body.html).not.toContain('Ana <b>')
  })

  it('devolve false quando o provedor falha', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => 'x'
    })
    const service = makeService({
      MAILERSEND_API_KEY: 'key',
      MAILERSEND_API_URL: 'http://mocks/mailersend/v1'
    })

    await expect(
      service.sendPasswordResetRejected({ email: 'a@b.com', name: 'Ana' })
    ).resolves.toBe(false)
  })

  it('não envia aprovação sem a URL da tela de nova senha', async () => {
    const service = makeService({
      MAILERSEND_API_KEY: 'key',
      MAILERSEND_API_URL: 'http://mocks/mailersend/v1'
    })

    await expect(
      service.sendPasswordResetApproved({
        email: 'a@b.com',
        name: 'Ana',
        token: 't'
      })
    ).resolves.toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
