import { AwsCognitoAdapter } from '@/shared/infra/cognito/aws-cognito.adapter'
import {
  createCognitoPort,
  resolveCognitoProvider
} from '@/shared/infra/cognito/cognito.factory'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'
import { envSchema } from '@/shared/config/env.validation'

const base = { region: 'us-east-2' }

describe('seleção do provedor do Cognito', () => {
  it('padrão é fake quando não há user pool', () => {
    expect(resolveCognitoProvider({})).toBe('fake')
    expect(createCognitoPort(base)).toBeInstanceOf(FakeCognitoAdapter)
  })

  it('com user pool e sem provider escolhe aws', () => {
    expect(resolveCognitoProvider({ userPoolId: 'us-east-2_ABC' })).toBe('aws')
  })

  it('COGNITO_PROVIDER explícito vence', () => {
    expect(
      resolveCognitoProvider({ provider: 'fake', userPoolId: 'us-east-2_ABC' })
    ).toBe('fake')
  })

  it('aws e local constroem o adaptador do SDK', () => {
    const common = {
      ...base,
      userPoolId: 'us-east-2_ABC',
      clientId: 'cid',
      clientSecret: 'segredo'
    }
    expect(createCognitoPort({ ...common, provider: 'aws' })).toBeInstanceOf(
      AwsCognitoAdapter
    )
    expect(
      createCognitoPort({
        ...common,
        userPoolId: 'local_abc',
        provider: 'local',
        endpoint: 'http://localhost:9229/'
      })
    ).toBeInstanceOf(AwsCognitoAdapter)
  })

  it('aws sem client id falha cedo com mensagem clara', () => {
    expect(() =>
      createCognitoPort({ ...base, provider: 'aws', userPoolId: 'us-east-2_A' })
    ).toThrow(/COGNITO_BACKEND_CLIENT_ID/)
    expect(() =>
      createCognitoPort({
        ...base,
        provider: 'local',
        userPoolId: 'local_a',
        clientId: 'c'
      })
    ).toThrow(/COGNITO_ENDPOINT/)
  })
})

describe('variáveis de ambiente do Cognito', () => {
  // Só os campos do Cognito: o schema completo exige o resto do ambiente.
  const cognito = envSchema.pick({
    COGNITO_USER_POOL_ID: true,
    COGNITO_PROVIDER: true,
    COGNITO_ENDPOINT: true
  })

  it('aceita local_<id>, COGNITO_PROVIDER e COGNITO_ENDPOINT', () => {
    const out = cognito.parse({
      COGNITO_USER_POOL_ID: 'local_abc123',
      COGNITO_PROVIDER: 'local',
      COGNITO_ENDPOINT: 'http://localhost:9229'
    })
    expect(out.COGNITO_PROVIDER).toBe('local')
  })

  it('continua aceitando o formato da AWS e tudo opcional', () => {
    expect(
      cognito.parse({ COGNITO_USER_POOL_ID: 'us-east-2_AbC123' })
    ).toBeDefined()
    expect(cognito.parse({})).toEqual({})
  })

  it('rejeita provider desconhecido e pool malformado', () => {
    expect(cognito.safeParse({ COGNITO_PROVIDER: 'outro' }).success).toBe(false)
    expect(cognito.safeParse({ COGNITO_USER_POOL_ID: 'xyz' }).success).toBe(
      false
    )
  })
})
