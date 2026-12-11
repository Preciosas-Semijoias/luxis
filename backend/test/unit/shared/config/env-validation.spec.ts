import { envSchema } from '@/shared/config/env.validation'

const base = { NODE_ENV: 'production', JWT_SECRET: 'x' }
const chave32 = Buffer.alloc(32, 7).toString('base64')

describe('envSchema (variaveis da AWS)', () => {
  it('aceita ausencia de todas as variaveis novas', () => {
    expect(envSchema.safeParse(base).success).toBe(true)
  })

  it('aceita valores bem formados', () => {
    const r = envSchema.safeParse({
      ...base,
      COGNITO_USER_POOL_ID: 'us-east-2_AbC123xyz',
      COGNITO_ISSUER:
        'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_AbC123xyz',
      COGNITO_BACKEND_CLIENT_ID: '1abc2def3ghi',
      COGNITO_BACKEND_CLIENT_SECRET: 'segredo-sintetico',
      CPF_KMS_KEY_ID: 'alias/preciosas-cpf',
      CPF_HASH_KEY: chave32,
      CPF_VAULT_KEY: chave32,
      DB_SSL: 'false',
      DB_SSL_CA_PATH: '/certs/rds.pem',
      DB_SSL_REJECT_UNAUTHORIZED: 'true'
    })
    expect(r.success).toBe(true)
  })

  it.each([
    ['COGNITO_USER_POOL_ID', 'sem-regiao'],
    ['COGNITO_ISSUER', 'http://cognito-idp.us-east-2.amazonaws.com/x'],
    ['CPF_KMS_KEY_ID', 'chave invalida'],
    ['CPF_HASH_KEY', 'curta'],
    ['CPF_VAULT_KEY', Buffer.alloc(16).toString('base64')],
    ['DB_SSL', 'talvez'],
    ['DB_SSL_REJECT_UNAUTHORIZED', 'sim']
  ])('rejeita %s mal formada', (nome, valor) => {
    expect(envSchema.safeParse({ ...base, [nome]: valor }).success).toBe(false)
  })

  it('aceita CPF_KMS_KEY_ID como UUID e como ARN', () => {
    for (const v of [
      '1234abcd-12ab-34cd-56ef-1234567890ab',
      'arn:aws:kms:us-east-2:123456789012:key/1234abcd-12ab-34cd-56ef-1234567890ab',
      'arn:aws:kms:us-east-2:123456789012:alias/preciosas-cpf'
    ]) {
      expect(envSchema.safeParse({ ...base, CPF_KMS_KEY_ID: v }).success).toBe(
        true
      )
    }
  })
})
