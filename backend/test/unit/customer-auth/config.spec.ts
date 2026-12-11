import { AppConfigService } from '@/shared/config/app-config.service'

const config = (env: Record<string, string | undefined>) =>
  new AppConfigService({
    get: (key: string, fallback?: unknown) => env[key] ?? fallback
  } as never)

describe('AppConfigService: opções da autenticação de cliente', () => {
  it('cookie Secure em tudo, menos development e test', () => {
    expect(config({ NODE_ENV: 'production' }).getCustomerCookieSecure()).toBe(
      true
    )
    expect(config({ NODE_ENV: 'spec' }).getCustomerCookieSecure()).toBe(true)
    expect(config({ NODE_ENV: 'development' }).getCustomerCookieSecure()).toBe(
      false
    )
    expect(config({ NODE_ENV: 'test' }).getCustomerCookieSecure()).toBe(false)
  })

  it('rotina de remoção: padrão ligado só em produção, CUSTOMER_PURGE_ENABLED manda', () => {
    expect(config({ NODE_ENV: 'production' }).isCustomerPurgeEnabled()).toBe(
      true
    )
    expect(config({ NODE_ENV: 'development' }).isCustomerPurgeEnabled()).toBe(
      false
    )
    expect(
      config({
        NODE_ENV: 'production',
        CUSTOMER_PURGE_ENABLED: 'false'
      }).isCustomerPurgeEnabled()
    ).toBe(false)
    expect(
      config({
        NODE_ENV: 'development',
        CUSTOMER_PURGE_ENABLED: 'true'
      }).isCustomerPurgeEnabled()
    ).toBe(true)
  })

  it('piso de latência: 0 em teste, 400 ms nos demais, AUTH_MIN_RESPONSE_MS manda', () => {
    expect(config({ NODE_ENV: 'test' }).getAuthMinResponseMs()).toBe(0)
    expect(config({ NODE_ENV: 'production' }).getAuthMinResponseMs()).toBe(400)
    expect(
      config({
        NODE_ENV: 'production',
        AUTH_MIN_RESPONSE_MS: '250'
      }).getAuthMinResponseMs()
    ).toBe(250)
    expect(
      config({
        NODE_ENV: 'production',
        AUTH_MIN_RESPONSE_MS: 'abc'
      }).getAuthMinResponseMs()
    ).toBe(400)
  })
})
