import { createHmac } from 'node:crypto'

/** SECRET_HASH do Cognito: base64(HMAC-SHA256(segredo, username + clientId)). */
export function computeSecretHash(
  username: string,
  clientId: string,
  clientSecret: string
): string {
  return createHmac('sha256', clientSecret)
    .update(username + clientId)
    .digest('base64')
}
