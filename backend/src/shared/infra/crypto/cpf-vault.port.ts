/** Token de injeção da porta do cofre de CPF. */
export const CPF_VAULT = 'CpfVault'

/**
 * Nome da chave do contexto de cifra que carrega o id da cliente (KMS
 * `EncryptionContext`; no adaptador local vira AAD do AES-GCM). A política da
 * chave KMS `alias/preciosas-cpf` deve exigir a presença desta chave
 * (`kms:EncryptionContextKeys`). Ver docs/LGPD.md, lacuna 15.
 */
export const CPF_CONTEXT_CUSTOMER_KEY = 'customer_id'

/** Valor fixo da chave de contexto `purpose` (amarra a chave de dados ao uso). */
export const CPF_CONTEXT_PURPOSE = 'preciosas-cpf'

/** Formatos antigos (sem id da cliente no contexto): só leitura. */
export function isLegacyCpfCipher(cipher: string): boolean {
  return cipher.startsWith('v1:') || cipher.startsWith('v1k:')
}

/**
 * Cofre de CPF. A cifra fica amarrada ao id da cliente: copiá-la para outra
 * linha não decifra. `decrypt` só pode ser chamado por
 * `CustomerCpfService.decryptOwnCpf` (exportação da própria cliente e re-cifra
 * de formato antigo); um teste varre o código e falha se outro arquivo o chamar.
 *
 * Compatibilidade: cifras antigas (`v1:` local, `v1k:` KMS), feitas sem o id,
 * ainda são lidas por um fallback explícito (sem o id no contexto) até serem
 * re-cifradas (`isLegacyCpfCipher`).
 */
export interface CpfVault {
  encrypt(cpfDigits: string, customerId: string): Promise<string>
  decrypt(cipher: string, customerId: string): Promise<string>
}
