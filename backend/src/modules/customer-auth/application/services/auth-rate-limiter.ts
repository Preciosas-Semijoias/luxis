import { createHash, randomBytes } from 'node:crypto'
import { Injectable, Optional } from '@nestjs/common'

export interface RateLimitResult {
  allowed: boolean
  /** Segundos até a janela abrir de novo (só quando bloqueado). */
  retryAfterSec: number
}

interface Bucket {
  count: number
  resetAt: number
}

/**
 * Limite de taxa em memória, por chave, com TTL. As chaves são derivadas por
 * SHA-256 com um sal aleatório do processo: nem o e-mail nem o IP ficam em
 * claro na memória. Instância por processo (com várias tarefas o limite vale
 * por tarefa; o teto real de segurança continua sendo o do Cognito).
 */
@Injectable()
export class AuthRateLimiter {
  private readonly buckets = new Map<string, Bucket>()
  private readonly salt = randomBytes(16)

  // `@Optional`: o Nest não tenta injetar o número (só os testes passam um teto menor).
  constructor(@Optional() private readonly maxKeys: number = 50_000) {}

  /** Chave composta: escopo + IP (opcional) + hash do e-mail normalizado (opcional). */
  key(scope: string, ip: string | undefined, email: string | undefined) {
    const parts = [scope]
    if (ip !== undefined) parts.push(this.hash(`ip:${ip}`))
    if (email !== undefined) {
      parts.push(this.hash(`email:${email.trim().toLowerCase()}`))
    }
    return parts.join(':')
  }

  consume(key: string, limit: number, windowMs: number): RateLimitResult {
    const now = Date.now()
    let bucket = this.buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      this.makeRoom(now)
      bucket = { count: 0, resetAt: now + windowMs }
      this.buckets.set(key, bucket)
    }
    if (bucket.count >= limit) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
      }
    }
    bucket.count += 1
    return { allowed: true, retryAfterSec: 0 }
  }

  /** Já estourou o limite? Não conta nada (para limites que só contam falhas). */
  isBlocked(key: string, limit: number): RateLimitResult {
    const bucket = this.buckets.get(key)
    if (!bucket || bucket.resetAt <= Date.now() || bucket.count < limit) {
      return { allowed: true, retryAfterSec: 0 }
    }
    return {
      allowed: false,
      retryAfterSec: Math.max(
        1,
        Math.ceil((bucket.resetAt - Date.now()) / 1000)
      )
    }
  }

  size(): number {
    return this.buckets.size
  }

  /** Só para testes: as chaves guardadas. */
  debugKeys(): IterableIterator<string> {
    return this.buckets.keys()
  }

  private hash(value: string): string {
    return createHash('sha256')
      .update(this.salt)
      .update(value)
      .digest('hex')
      .slice(0, 32)
  }

  /** Mantém a memória limitada: tira as expiradas e, se preciso, as mais antigas. */
  private makeRoom(now: number) {
    if (this.buckets.size < this.maxKeys) return
    for (const [k, b] of this.buckets)
      if (b.resetAt <= now) this.buckets.delete(k)
    // Map preserva a ordem de inserção: o que sobrar mais antigo sai primeiro.
    for (const k of this.buckets.keys()) {
      if (this.buckets.size < this.maxKeys) break
      this.buckets.delete(k)
    }
  }
}
