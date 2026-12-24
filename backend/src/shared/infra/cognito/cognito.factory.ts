import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider'
import { AwsCognitoAdapter } from '@/shared/infra/cognito/aws-cognito.adapter'
import {
  CognitoJwtVerifier,
  jwksFetcher
} from '@/shared/infra/cognito/cognito-jwt-verifier'
import { CognitoPort } from '@/shared/infra/cognito/cognito.port'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'

export type CognitoProviderName = 'aws' | 'fake' | 'local'

export interface CognitoSettings {
  provider?: CognitoProviderName
  userPoolId?: string
  issuer?: string
  clientId?: string
  clientSecret?: string
  endpoint?: string
  region: string
  /** NODE_ENV=production: o provedor `fake`/`local` vira erro no boot. */
  isProduction?: boolean
}

/** Sem COGNITO_PROVIDER: `fake` se não há pool (dev/teste), senão `aws`. */
export function resolveCognitoProvider(
  settings: Pick<CognitoSettings, 'provider' | 'userPoolId'>
): CognitoProviderName {
  if (settings.provider) return settings.provider
  return settings.userPoolId ? 'aws' : 'fake'
}

/** Região do pool (`us-east-2_abc` -> `us-east-2`); cai na configurada. */
function regionOf(settings: CognitoSettings): string {
  const prefix = settings.userPoolId?.split('_')[0]
  return prefix && prefix !== 'local' ? prefix : settings.region
}

function required(value: string | undefined, name: string): string {
  if (!value)
    throw new Error(`${name} é obrigatório para este COGNITO_PROVIDER`)
  return value
}

export function createCognitoPort(settings: CognitoSettings): CognitoPort {
  const provider = resolveCognitoProvider(settings)
  if (settings.isProduction && provider !== 'aws') {
    // Nunca sobe em produção com contas falsas (qualquer senha entraria).
    throw new Error(
      `COGNITO_PROVIDER=${provider} não é permitido em produção: configure o provedor aws (COGNITO_USER_POOL_ID e COGNITO_BACKEND_CLIENT_ID)`
    )
  }
  if (provider === 'fake') return new FakeCognitoAdapter()

  const userPoolId = required(settings.userPoolId, 'COGNITO_USER_POOL_ID')
  const clientId = required(settings.clientId, 'COGNITO_BACKEND_CLIENT_ID')
  const region = regionOf(settings)

  if (provider === 'local') {
    const endpoint = required(settings.endpoint, 'COGNITO_ENDPOINT').replace(
      /\/$/,
      ''
    )
    const verifier = new CognitoJwtVerifier({
      // O host do issuer muda entre host e container; só o pool é conferido.
      issuerMatches: (iss) => iss.endsWith(`/${userPoolId}`),
      clientId,
      fetchKeys: jwksFetcher(`${endpoint}/${userPoolId}/.well-known/jwks.json`)
    })
    return new AwsCognitoAdapter({
      client: new CognitoIdentityProviderClient({
        region,
        endpoint,
        // O cognito-local não valida credenciais.
        credentials: { accessKeyId: 'local', secretAccessKey: 'local' }
      }),
      clientId,
      clientSecret: settings.clientSecret,
      userPoolId,
      verifier,
      assumeVerifiedWhenAbsent: true
    })
  }

  const issuer =
    settings.issuer ??
    `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`
  return new AwsCognitoAdapter({
    // Credenciais pela cadeia padrão (papel da instância na AWS).
    client: new CognitoIdentityProviderClient({ region }),
    clientId,
    clientSecret: settings.clientSecret,
    userPoolId,
    verifier: new CognitoJwtVerifier({
      issuer,
      clientId,
      fetchKeys: jwksFetcher(`${issuer}/.well-known/jwks.json`)
    })
  })
}
