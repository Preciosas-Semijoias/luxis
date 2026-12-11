import {
  CPF_CONTEXT_CUSTOMER_KEY,
  CPF_CONTEXT_PURPOSE,
  CpfVault
} from '@/shared/infra/crypto/cpf-vault.port'
import {
  gcmDecrypt,
  gcmEncrypt,
  parseKey32
} from '@/shared/infra/crypto/key.util'

const PREFIX = 'v2:'
// Formato antigo (sem id da cliente): só leitura, fallback explícito.
const LEGACY_PREFIX = 'v1:'

/** AAD equivalente ao EncryptionContext do KMS (mesmas chaves, ordem fixa). */
const aadFor = (customerId: string) =>
  `purpose=${CPF_CONTEXT_PURPOSE};${CPF_CONTEXT_CUSTOMER_KEY}=${customerId}`

/**
 * Adaptador local (dev/teste): AES-256-GCM com `CPF_VAULT_KEY`.
 * Formato: `v2:<base64(iv|tag|ct)>`, com o id da cliente como AAD
 * (o `v1:` antigo, sem AAD, só é lido).
 */
export class LocalCpfVault implements CpfVault {
  constructor(private readonly keyBase64: string | undefined) {}

  async encrypt(cpfDigits: string, customerId: string): Promise<string> {
    const key = parseKey32(this.keyBase64, 'CPF_VAULT_KEY')
    return (
      PREFIX + gcmEncrypt(key, cpfDigits, aadFor(customerId)).toString('base64')
    )
  }

  async decrypt(cipher: string, customerId: string): Promise<string> {
    const key = parseKey32(this.keyBase64, 'CPF_VAULT_KEY')
    if (cipher.startsWith(LEGACY_PREFIX)) {
      return gcmDecrypt(
        key,
        Buffer.from(cipher.slice(LEGACY_PREFIX.length), 'base64')
      )
    }
    if (!cipher.startsWith(PREFIX)) {
      throw new Error('Cifra de CPF com formato desconhecido')
    }
    return gcmDecrypt(
      key,
      Buffer.from(cipher.slice(PREFIX.length), 'base64'),
      aadFor(customerId)
    )
  }
}
