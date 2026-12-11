import { createHmac } from 'node:crypto'
import { computeSecretHash } from '@/shared/infra/cognito/secret-hash'

describe('computeSecretHash', () => {
  it('bate com o vetor conhecido (HMAC-SHA256 base64 de username+clientId)', () => {
    // vetor calculado de forma independente (openssl dgst -sha256 -hmac -binary | base64)
    expect(
      computeSecretHash('user@example.com', 'abc123client', 'segredo')
    ).toBe('Ou60sLNHuwMmafBmyZ0ILraErem39T3kOrvU3QYyAHI=')
  })

  it('é HMAC-SHA256 base64 de username concatenado ao clientId', () => {
    const esperado = createHmac('sha256', 's3')
      .update('mariacid')
      .digest('base64')
    expect(computeSecretHash('maria', 'cid', 's3')).toBe(esperado)
  })
})
