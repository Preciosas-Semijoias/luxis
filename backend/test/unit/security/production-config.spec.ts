import { AppConfigService } from '@/shared/config/app-config.service'
import {
  envSchema,
  productionConfigErrors
} from '@/shared/config/env.validation'
import { createCognitoPort } from '@/shared/infra/cognito/cognito.factory'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'
import { createCpfVault } from '@/shared/infra/crypto/cpf-vault.factory'

const chave32 = Buffer.alloc(32, 7).toString('base64')
const prod = {
  NODE_ENV: 'production',
  JWT_SECRET: 'x',
  COGNITO_USER_POOL_ID: 'us-east-2_AbC123xyz',
  COGNITO_BACKEND_CLIENT_ID: '1abc2def3ghi',
  CPF_VAULT_PROVIDER: 'kms',
  CPF_KMS_KEY_ID: 'alias/preciosas-cpf',
  CORS_ORIGINS: 'https://site.example.com'
}
const errorsFor = (extra: Record<string, unknown> = {}) =>
  productionConfigErrors(envSchema.parse({ ...prod, ...extra }))
const withoutKey = (key: string) => {
  const copy: Record<string, unknown> = { ...prod }
  delete copy[key]
  return productionConfigErrors(envSchema.parse(copy))
}

describe('configuração de produção recusada no boot', () => {
  it('configuração completa em produção passa', () => {
    expect(errorsFor()).toEqual([])
  })

  it('dev e teste não são tocados (fake, sem cofre, CORS *)', () => {
    for (const NODE_ENV of ['development', 'test', 'spec']) {
      expect(
        productionConfigErrors(
          envSchema.parse({ NODE_ENV, JWT_SECRET: 'x', CORS_ORIGINS: '*' })
        )
      ).toEqual([])
    }
  })

  it('Cognito fake (explícito ou por falta de pool) e local são recusados', () => {
    expect(errorsFor({ COGNITO_PROVIDER: 'fake' }).join()).toMatch(/fake/)
    expect(withoutKey('COGNITO_USER_POOL_ID').join()).toMatch(/fake/)
    expect(
      errorsFor({
        COGNITO_PROVIDER: 'local',
        COGNITO_ENDPOINT: 'http://x:1'
      }).join()
    ).toMatch(/local/)
  })

  it('provider aws sem client id é recusado', () => {
    expect(withoutKey('COGNITO_BACKEND_CLIENT_ID').join()).toMatch(
      /COGNITO_BACKEND_CLIENT_ID/
    )
  })

  it('cofre de CPF: provedor ausente, kms sem chave e local sem chave são recusados', () => {
    expect(withoutKey('CPF_VAULT_PROVIDER').join()).toMatch(
      /CPF_VAULT_PROVIDER/
    )
    expect(withoutKey('CPF_KMS_KEY_ID').join()).toMatch(/CPF_KMS_KEY_ID/)
    expect(errorsFor({ CPF_VAULT_PROVIDER: 'local' }).join()).toMatch(
      /CPF_VAULT_KEY/
    )
    expect(
      errorsFor({ CPF_VAULT_PROVIDER: 'local', CPF_VAULT_KEY: chave32 })
    ).toEqual([])
  })

  it('geocodificação fixed e CORS * são recusados', () => {
    expect(errorsFor({ GEOCODING_PROVIDER: 'fixed' }).join()).toMatch(/fixed/)
    expect(errorsFor({ GEOCODING_PROVIDER: 'aws' })).toEqual([])
    expect(errorsFor({ CORS_ORIGINS: '*' }).join()).toMatch(/CORS_ORIGINS/)
    expect(errorsFor({ CORS_ORIGINS: 'https://a.com, *' }).join()).toMatch(
      /CORS_ORIGINS/
    )
  })
})

describe('fábricas em produção', () => {
  it('createCognitoPort recusa fake/local em produção e mantém dev', () => {
    const base = { region: 'us-east-2' }
    expect(() => createCognitoPort({ ...base, isProduction: true })).toThrow(
      /produção/
    )
    expect(() =>
      createCognitoPort({ ...base, provider: 'fake', isProduction: true })
    ).toThrow(/produção/)
    expect(createCognitoPort(base)).toBeInstanceOf(FakeCognitoAdapter)
  })

  it('createCognitoPort aws em produção exige pool e client id', () => {
    const base = { region: 'us-east-2', provider: 'aws' as const }
    expect(() =>
      createCognitoPort({
        ...base,
        isProduction: true,
        userPoolId: 'us-east-2_A'
      })
    ).toThrow(/COGNITO_BACKEND_CLIENT_ID/)
    expect(() =>
      createCognitoPort({ ...base, isProduction: true, clientId: 'c' })
    ).toThrow(/COGNITO_USER_POOL_ID/)
    expect(
      createCognitoPort({
        ...base,
        isProduction: true,
        userPoolId: 'us-east-2_A',
        clientId: 'c'
      })
    ).toBeDefined()
  })

  it('cofre de CPF em produção nunca cai para local em silêncio', () => {
    expect(() =>
      createCpfVault({ isProduction: true, region: 'us-east-2' })
    ).toThrow(/CPF_VAULT_PROVIDER/)
  })
})

describe('AppConfigService', () => {
  const config = (env: Record<string, string>) =>
    new AppConfigService({
      get: (k: string, d?: unknown) => env[k] ?? d
    } as never)

  it('CORS_ORIGINS=* é erro em produção e continua valendo em dev', () => {
    expect(() =>
      config({ NODE_ENV: 'production', CORS_ORIGINS: '*' }).getCorsOrigins()
    ).toThrow(/CORS_ORIGINS/)
    expect(
      config({ NODE_ENV: 'development', CORS_ORIGINS: '*' }).getCorsOrigins()
    ).toEqual(['*'])
    expect(
      config({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://a.com,https://b.com'
      }).getCorsOrigins()
    ).toEqual(['https://a.com', 'https://b.com'])
  })

  it('saltos de proxy, segredo do proxy e limites diários têm padrão', () => {
    const dev = config({ NODE_ENV: 'development' })
    expect(dev.getTrustProxyHops()).toBe(0)
    expect(dev.getSiteProxySecret()).toBeUndefined()
    expect(dev.getOrdersPerCustomerPerDay()).toBe(20)
    expect(dev.getCepChangesPerCustomerPerDay()).toBe(5)
    expect(config({ NODE_ENV: 'production' }).getTrustProxyHops()).toBe(1)
    const custom = config({
      NODE_ENV: 'production',
      TRUST_PROXY_HOPS: '2',
      LEADS_PER_CUSTOMER_PER_DAY: '7',
      CEP_CHANGES_PER_CUSTOMER_PER_DAY: '0'
    })
    expect(custom.getTrustProxyHops()).toBe(2)
    expect(custom.getOrdersPerCustomerPerDay()).toBe(7)
    // 0 não é limite válido: volta ao padrão
    expect(custom.getCepChangesPerCustomerPerDay()).toBe(5)
  })
})
