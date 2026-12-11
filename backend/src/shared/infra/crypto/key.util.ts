import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'

/** Decodifica uma chave de 32 bytes em base64; o erro nunca ecoa a chave. */
export function parseKey32(value: string | undefined, name: string): Buffer {
  if (!value) throw new Error(`${name} não configurada`)
  const key = Buffer.from(value, 'base64')
  if (key.length !== 32) {
    throw new Error(`${name} inválida: esperado 32 bytes em base64`)
  }
  return key
}

const IV_LEN = 12
const TAG_LEN = 16

/**
 * AES-256-GCM: devolve iv(12) | tag(16) | ciphertext, com IV aleatório.
 * `aad` (dados autenticados adicionais) amarra a cifra a um contexto: sem o
 * mesmo `aad` a decifra falha.
 */
export function gcmEncrypt(
  key: Buffer,
  plaintext: string,
  aad?: string
): Buffer {
  const iv = randomBytes(IV_LEN)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  if (aad !== undefined) cipher.setAAD(Buffer.from(aad, 'utf8'))
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), ct])
}

/** Inverso de gcmEncrypt; lança se o conteúdo foi adulterado. */
export function gcmDecrypt(key: Buffer, payload: Buffer, aad?: string): string {
  if (payload.length < IV_LEN + TAG_LEN) {
    throw new Error('Cifra de CPF com formato inválido')
  }
  const iv = payload.subarray(0, IV_LEN)
  const tag = payload.subarray(IV_LEN, IV_LEN + TAG_LEN)
  const ct = payload.subarray(IV_LEN + TAG_LEN)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  if (aad !== undefined) decipher.setAAD(Buffer.from(aad, 'utf8'))
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
}
