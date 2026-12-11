import { createPublicKey, createVerify, JsonWebKey } from 'node:crypto'
import { CognitoError } from '@/shared/infra/cognito/cognito.errors'
import { VerifiedAccessToken } from '@/shared/infra/cognito/cognito.port'

type Jwk = JsonWebKey & { kid?: string }

export interface CognitoJwtVerifierOptions {
  /** Issuer esperado (comparação exata). */
  issuer?: string
  /** Alternativa ao issuer exato (cognito-local, cujo host varia entre host e container). */
  issuerMatches?: (issuer: string) => boolean
  clientId: string
  /** Busca as chaves do JWKS. */
  fetchKeys: () => Promise<Jwk[]>
  /** Validade do cache do JWKS (padrão 1 h). */
  cacheTtlMs?: number
  /** Intervalo mínimo entre recargas forçadas por kid desconhecido (padrão 60 s). */
  refetchCooldownMs?: number
  /** Tolerância de relógio em segundos (padrão 30). */
  clockToleranceSec?: number
}

const invalid = () => new CognitoError('InvalidCredentials', 'token inválido')

/** Busca o JWKS de um endereço (fetch global do Node). */
export function jwksFetcher(url: string): () => Promise<Jwk[]> {
  return async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) throw new CognitoError('Unknown', 'JWKS indisponível')
    const body = (await response.json()) as { keys?: Jwk[] }
    return body.keys ?? []
  }
}

/** Valida access tokens do Cognito (RS256) contra o JWKS do pool. */
export class CognitoJwtVerifier {
  private keys = new Map<string, Jwk>()
  private loadedAt = 0

  constructor(private readonly options: CognitoJwtVerifierOptions) {}

  async verify(token: string): Promise<VerifiedAccessToken> {
    const parts = token.split('.')
    if (parts.length !== 3) throw invalid()
    let header: { alg?: string; kid?: string }
    let claims: Record<string, unknown>
    try {
      header = JSON.parse(Buffer.from(parts[0], 'base64url').toString())
      claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
    } catch {
      throw invalid()
    }
    // Só RS256: recusa "none" e confusão de algoritmo.
    if (header.alg !== 'RS256' || !header.kid) throw invalid()

    const jwk = await this.keyFor(header.kid)
    if (!jwk) throw invalid()

    const signatureOk = createVerify('RSA-SHA256')
      .update(`${parts[0]}.${parts[1]}`)
      .verify(
        createPublicKey({ key: jwk, format: 'jwk' }),
        Buffer.from(parts[2], 'base64url')
      )
    if (!signatureOk) throw invalid()

    const {
      issuer,
      issuerMatches,
      clientId,
      clockToleranceSec = 30
    } = this.options
    const iss = typeof claims.iss === 'string' ? claims.iss : ''
    const issuerOk = issuerMatches ? issuerMatches(iss) : iss === issuer
    const now = Math.floor(Date.now() / 1000)
    if (
      !issuerOk ||
      claims.token_use !== 'access' ||
      claims.client_id !== clientId ||
      typeof claims.exp !== 'number' ||
      claims.exp + clockToleranceSec < now ||
      typeof claims.sub !== 'string' ||
      !claims.sub
    ) {
      throw invalid()
    }
    return {
      sub: claims.sub,
      email: typeof claims.email === 'string' ? claims.email : undefined
    }
  }

  private async keyFor(kid: string): Promise<Jwk | undefined> {
    const { cacheTtlMs = 3_600_000, refetchCooldownMs = 60_000 } = this.options
    const now = Date.now()
    const stale = now - this.loadedAt > cacheTtlMs
    if (this.keys.size === 0 || stale) await this.reload()
    let key = this.keys.get(kid)
    // kid novo: o pool pode ter rotacionado a chave; recarrega (com intervalo mínimo).
    if (!key && Date.now() - this.loadedAt >= refetchCooldownMs) {
      await this.reload()
      key = this.keys.get(kid)
    }
    return key
  }

  private async reload(): Promise<void> {
    const list = await this.options.fetchKeys()
    this.keys = new Map(
      list.filter((k) => k.kid).map((k) => [k.kid as string, k])
    )
    this.loadedAt = Date.now()
  }
}
