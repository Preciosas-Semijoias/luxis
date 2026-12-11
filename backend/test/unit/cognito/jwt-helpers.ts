import {
  createSign,
  generateKeyPairSync,
  KeyObject,
  JsonWebKey
} from 'node:crypto'

// Utilitários de teste: par RSA gerado na hora e JWT RS256 assinado à mão.
export const ISSUER =
  'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_TESTPOOL'
export const CLIENT_ID = 'client-backend-teste'

const b64u = (input: Buffer | string) =>
  Buffer.from(input).toString('base64url')

export interface TestKey {
  kid: string
  privateKey: KeyObject
  jwk: JsonWebKey & { kid: string; alg: string; use: string }
}

export function makeKey(kid = 'kid-1'): TestKey {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048
  })
  const jwk = {
    ...publicKey.export({ format: 'jwk' }),
    kid,
    alg: 'RS256',
    use: 'sig'
  }
  return { kid, privateKey, jwk }
}

export function signRs256(
  key: TestKey,
  claims: Record<string, unknown>,
  header: Record<string, unknown> = {}
): string {
  const head = b64u(
    JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: key.kid, ...header })
  )
  const body = b64u(JSON.stringify(claims))
  const signature = createSign('RSA-SHA256')
    .update(`${head}.${body}`)
    .sign(key.privateKey)
  return `${head}.${body}.${b64u(signature)}`
}

export function accessClaims(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000)
  return {
    sub: 'sub-123',
    iss: ISSUER,
    client_id: CLIENT_ID,
    token_use: 'access',
    iat: now - 10,
    exp: now + 3600,
    username: 'sub-123',
    ...overrides
  }
}
