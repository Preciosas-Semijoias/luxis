import {
  DecryptCommand,
  GenerateDataKeyCommand,
  KMSClient
} from '@aws-sdk/client-kms'
import {
  CPF_CONTEXT_CUSTOMER_KEY,
  CPF_CONTEXT_PURPOSE,
  CpfVault
} from '@/shared/infra/crypto/cpf-vault.port'
import { gcmDecrypt, gcmEncrypt } from '@/shared/infra/crypto/key.util'

const PREFIX = 'v2k:'
// Formato antigo (contexto só com `purpose`): só leitura, fallback explícito.
const LEGACY_PREFIX = 'v1k:'

// Amarra a chave de dados ao uso e à cliente (o KMS a exige igual no Decrypt).
const encryptionContext = (customerId: string) => ({
  purpose: CPF_CONTEXT_PURPOSE,
  [CPF_CONTEXT_CUSTOMER_KEY]: customerId
})
const LEGACY_CONTEXT = { purpose: CPF_CONTEXT_PURPOSE }

/** Só o que usamos do cliente (facilita simular nos testes). */
export interface KmsLike {
  send(command: unknown): Promise<any>
}

/**
 * Adaptador KMS (produção), criptografia de envelope: `GenerateDataKey` gera
 * uma chave AES-256 por CPF; ciframos com AES-GCM e guardamos a chave de dados
 * cifrada pelo KMS junto do payload. O `EncryptionContext` leva `purpose` e
 * `customer_id`. Formato:
 * `v2k:<base64(u16 tamanho da chave cifrada | chave cifrada | iv|tag|ct)>`.
 */
export class KmsCpfVault implements CpfVault {
  private readonly client: KmsLike

  constructor(
    private readonly keyId: string | undefined,
    clientOrRegion: KmsLike | string = 'us-east-2'
  ) {
    this.client =
      typeof clientOrRegion === 'string'
        ? (new KMSClient({ region: clientOrRegion }) as KmsLike)
        : clientOrRegion
  }

  async encrypt(cpfDigits: string, customerId: string): Promise<string> {
    if (!this.keyId) throw new Error('CPF_KMS_KEY_ID não configurada')
    const out = await this.client.send(
      new GenerateDataKeyCommand({
        KeyId: this.keyId,
        KeySpec: 'AES_256',
        EncryptionContext: encryptionContext(customerId)
      })
    )
    if (!out.Plaintext || !out.CiphertextBlob) {
      throw new Error('KMS não devolveu a chave de dados')
    }
    const dataKey = Buffer.from(out.Plaintext)
    try {
      const wrapped = Buffer.from(out.CiphertextBlob)
      const len = Buffer.alloc(2)
      len.writeUInt16BE(wrapped.length)
      return (
        PREFIX +
        Buffer.concat([
          len,
          wrapped,
          gcmEncrypt(dataKey, cpfDigits, customerId)
        ]).toString('base64')
      )
    } finally {
      dataKey.fill(0)
    }
  }

  async decrypt(cipher: string, customerId: string): Promise<string> {
    const legacy = cipher.startsWith(LEGACY_PREFIX)
    if (!legacy && !cipher.startsWith(PREFIX)) {
      throw new Error('Cifra de CPF com formato desconhecido')
    }
    const raw = Buffer.from(
      cipher.slice((legacy ? LEGACY_PREFIX : PREFIX).length),
      'base64'
    )
    if (raw.length < 2) throw new Error('Cifra de CPF com formato inválido')
    const wrappedLen = raw.readUInt16BE(0)
    if (raw.length < 2 + wrappedLen) {
      throw new Error('Cifra de CPF com formato inválido')
    }
    const wrapped = raw.subarray(2, 2 + wrappedLen)
    const payload = raw.subarray(2 + wrappedLen)
    const out = await this.client.send(
      new DecryptCommand({
        CiphertextBlob: wrapped,
        EncryptionContext: legacy
          ? LEGACY_CONTEXT
          : encryptionContext(customerId),
        ...(this.keyId ? { KeyId: this.keyId } : {})
      })
    )
    if (!out.Plaintext) throw new Error('KMS não devolveu a chave de dados')
    const dataKey = Buffer.from(out.Plaintext)
    try {
      return gcmDecrypt(dataKey, payload, legacy ? undefined : customerId)
    } finally {
      dataKey.fill(0)
    }
  }
}
