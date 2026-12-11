import { CpfVault } from '@/shared/infra/crypto/cpf-vault.port'
import { KmsCpfVault } from '@/shared/infra/crypto/kms-cpf-vault'
import { LocalCpfVault } from '@/shared/infra/crypto/local-cpf-vault'

export interface CpfVaultOptions {
  provider?: string
  isProduction: boolean
  vaultKey?: string
  kmsKeyId?: string
  region: string
}

/**
 * Escolhe o adaptador. Padrão `local` só fora de produção; em produção a
 * ausência de `CPF_VAULT_PROVIDER` é erro (nunca cai para `local` em silêncio).
 */
export function createCpfVault(opts: CpfVaultOptions): CpfVault {
  const provider = opts.provider ?? (opts.isProduction ? undefined : 'local')
  if (provider === 'local') return new LocalCpfVault(opts.vaultKey)
  if (provider === 'kms') {
    if (!opts.kmsKeyId) {
      throw new Error('CPF_VAULT_PROVIDER=kms exige CPF_KMS_KEY_ID')
    }
    return new KmsCpfVault(opts.kmsKeyId, opts.region)
  }
  throw new Error(
    provider
      ? 'CPF_VAULT_PROVIDER inválido: use "local" ou "kms"'
      : 'CPF_VAULT_PROVIDER não configurado em produção: use "kms"'
  )
}

/**
 * Resolve o adaptador só no primeiro uso: o arranque da API não quebra sem a
 * configuração do cofre, mas qualquer uso sem ela falha com erro claro.
 */
export class LazyCpfVault implements CpfVault {
  private inner?: CpfVault
  constructor(private readonly build: () => CpfVault) {}

  private get vault(): CpfVault {
    this.inner ??= this.build()
    return this.inner
  }

  encrypt(cpfDigits: string, customerId: string): Promise<string> {
    return this.call((v) => v.encrypt(cpfDigits, customerId))
  }

  decrypt(cipher: string, customerId: string): Promise<string> {
    return this.call((v) => v.decrypt(cipher, customerId))
  }

  private async call<T>(fn: (v: CpfVault) => Promise<T>): Promise<T> {
    return fn(this.vault)
  }
}
