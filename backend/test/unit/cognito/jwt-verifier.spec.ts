import { CognitoError } from '@/shared/infra/cognito/cognito.errors'
import { CognitoJwtVerifier } from '@/shared/infra/cognito/cognito-jwt-verifier'
import {
  accessClaims,
  CLIENT_ID,
  ISSUER,
  makeKey,
  signRs256
} from './jwt-helpers'

describe('CognitoJwtVerifier', () => {
  const key = makeKey('kid-1')
  const other = makeKey('kid-1') // mesmo kid, chave diferente (assinatura inválida)
  const getKeys = jest.fn(async () => [key.jwk])
  const build = (fetchKeys = getKeys) =>
    new CognitoJwtVerifier({ issuer: ISSUER, clientId: CLIENT_ID, fetchKeys })

  beforeEach(() => getKeys.mockClear())

  it('aceita access token válido e devolve sub e e-mail', async () => {
    const token = signRs256(key, accessClaims({ email: 'a@b.com' }))
    await expect(build().verify(token)).resolves.toEqual({
      sub: 'sub-123',
      email: 'a@b.com'
    })
  })

  it('devolve e-mail ausente como undefined', async () => {
    const token = signRs256(key, accessClaims())
    await expect(build().verify(token)).resolves.toEqual({
      sub: 'sub-123',
      email: undefined
    })
  })

  it('rejeita assinatura inválida', async () => {
    const token = signRs256(other, accessClaims())
    await expect(build().verify(token)).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
  })

  it('rejeita issuer errado', async () => {
    const token = signRs256(key, accessClaims({ iss: `${ISSUER}X` }))
    await expect(build().verify(token)).rejects.toBeInstanceOf(CognitoError)
  })

  it('rejeita token_use=id', async () => {
    const token = signRs256(key, accessClaims({ token_use: 'id' }))
    await expect(build().verify(token)).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
  })

  it('rejeita token expirado', async () => {
    const past = Math.floor(Date.now() / 1000) - 100
    const token = signRs256(key, accessClaims({ exp: past }))
    await expect(build().verify(token)).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
  })

  it('rejeita client_id errado', async () => {
    const token = signRs256(key, accessClaims({ client_id: 'outro' }))
    await expect(build().verify(token)).rejects.toMatchObject({
      code: 'InvalidCredentials'
    })
  })

  it('rejeita alg diferente de RS256 (ex.: none e HS256)', async () => {
    const none = `${Buffer.from('{"alg":"none","kid":"kid-1"}').toString('base64url')}.${Buffer.from(JSON.stringify(accessClaims())).toString('base64url')}.`
    await expect(build().verify(none)).rejects.toBeInstanceOf(CognitoError)
    const hs = signRs256(key, accessClaims(), { alg: 'HS256' })
    await expect(build().verify(hs)).rejects.toBeInstanceOf(CognitoError)
  })

  it('rejeita lixo e kid desconhecido', async () => {
    await expect(build().verify('abc')).rejects.toBeInstanceOf(CognitoError)
    const unknown = makeKey('kid-x')
    const token = signRs256(unknown, accessClaims())
    await expect(build().verify(token)).rejects.toBeInstanceOf(CognitoError)
  })

  it('guarda o JWKS em cache entre verificações', async () => {
    const verifier = build()
    const token = signRs256(key, accessClaims())
    await verifier.verify(token)
    await verifier.verify(token)
    expect(getKeys).toHaveBeenCalledTimes(1)
  })

  it('recarrega o JWKS uma vez quando o kid é novo (rotação de chave)', async () => {
    const rotated = makeKey('kid-2')
    const fetchKeys = jest
      .fn()
      .mockResolvedValueOnce([key.jwk])
      .mockResolvedValue([key.jwk, rotated.jwk])
    const verifier = new CognitoJwtVerifier({
      issuer: ISSUER,
      clientId: CLIENT_ID,
      fetchKeys,
      refetchCooldownMs: 0
    })
    await verifier.verify(signRs256(key, accessClaims()))
    await expect(
      verifier.verify(signRs256(rotated, accessClaims()))
    ).resolves.toMatchObject({ sub: 'sub-123' })
    expect(fetchKeys).toHaveBeenCalledTimes(2)
  })

  it('issuerMatches substitui a comparação exata (cognito-local)', async () => {
    const verifier = new CognitoJwtVerifier({
      issuerMatches: (iss) => iss.endsWith('/local_POOL'),
      clientId: CLIENT_ID,
      fetchKeys: getKeys
    })
    const token = signRs256(
      key,
      accessClaims({ iss: 'http://localhost:9229/local_POOL' })
    )
    await expect(verifier.verify(token)).resolves.toMatchObject({
      sub: 'sub-123'
    })
  })
})
