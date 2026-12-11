import { createHmac, timingSafeEqual } from 'crypto'
import { parseKey32 } from '@/shared/infra/crypto/key.util'

/**
 * HMAC-SHA256 (hex) do CPF em dígitos, com `CPF_HASH_KEY`. É a única forma de
 * busca/duplicidade de CPF. A chave é validada no uso (o arranque da API não
 * depende dela); ausente ou curta → erro claro, sem ecoar o valor.
 */
export class CpfHasher {
  constructor(private readonly keyBase64: string | undefined) {}

  hash(cpfDigits: string): string {
    const key = parseKey32(this.keyBase64, 'CPF_HASH_KEY')
    return createHmac('sha256', key).update(cpfDigits).digest('hex')
  }

  /** Comparação em tempo constante entre dois hashes hex. */
  equals(a: string, b: string): boolean {
    const ba = Buffer.from(a, 'utf8')
    const bb = Buffer.from(b, 'utf8')
    return ba.length === bb.length && timingSafeEqual(ba, bb)
  }
}
