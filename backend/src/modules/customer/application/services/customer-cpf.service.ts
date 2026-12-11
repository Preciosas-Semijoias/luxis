import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { UUID } from 'crypto'
import { CustomerRepository } from '@/modules/customer/domain/repositories/customer.repository'
import { Cpf } from '@/modules/customer/domain/value-objects/cpf.vo'
import { CpfHasher } from '@/shared/infra/crypto/cpf-hasher'
import {
  CPF_VAULT,
  CpfVault,
  isLegacyCpfCipher
} from '@/shared/infra/crypto/cpf-vault.port'

export interface ProtectedCpf {
  hash: string
  cipher: string
  mask: string
}

/**
 * Proteção do CPF da cliente: hash (busca/duplicidade), cifra (recuperável só
 * pela exportação da própria titular) e máscara (exibição). O CPF em claro
 * nunca é registrado em log nem devolvido por este serviço, exceto em
 * `decryptOwnCpf`.
 */
@Injectable()
export class CustomerCpfService {
  constructor(
    @Inject('CpfHasher') private readonly hasher: CpfHasher,
    @Inject(CPF_VAULT) private readonly vault: CpfVault,
    @Inject('CustomerRepository')
    private readonly customerRepository: CustomerRepository
  ) {}

  /** Hash e máscara (sem cifrar): serve para consultar duplicidade antes de o id da cliente estar definido. */
  fingerprint(cpfRaw: string): { hash: string; mask: string } {
    const cpf = new Cpf(cpfRaw)
    return { hash: this.hasher.hash(cpf.getValue()), mask: cpf.mask() }
  }

  /** `customerId` entra no contexto de cifra: a cifra só decifra para essa cliente. */
  async protect(cpfRaw: string, customerId: UUID): Promise<ProtectedCpf> {
    const cpf = new Cpf(cpfRaw)
    return {
      hash: this.hasher.hash(cpf.getValue()),
      cipher: await this.vault.encrypt(cpf.getValue(), customerId),
      mask: cpf.mask()
    }
  }

  /** O CPF já está em uso por outra cliente? (consulta pelo hash) */
  async isTaken(cpfRaw: string, exceptCustomerId?: UUID): Promise<boolean> {
    const hash = this.hasher.hash(new Cpf(cpfRaw).getValue())
    const found = await this.customerRepository.findByCpfHash(hash)
    return !!found && found.id !== exceptCustomerId
  }

  /**
   * ATENÇÃO: único ponto do sistema que decifra CPF. Deve ser usado SÓ pela
   * exportação de dados da própria cliente (`GET /me/export`, tarefa 2.5).
   * Nenhum endpoint, log ou resposta administrativa pode chamá-lo; o teste
   * "Guarda: só o CustomerCpfService decifra CPF" falha se outro arquivo
   * chamar `vault.decrypt`.
   */
  async decryptOwnCpf(customerId: UUID): Promise<string | null> {
    const customer = await this.customerRepository.findById(customerId)
    if (!customer) throw new NotFoundException('Customer not found')
    if (!customer.cpfCipher) return null
    const cpf = await this.vault.decrypt(customer.cpfCipher, customer.id)
    // Cifra de formato antigo (sem o id no contexto): re-cifra ao ler.
    if (isLegacyCpfCipher(customer.cpfCipher)) {
      await this.customerRepository.updateCpfCipher(
        customer.id,
        await this.vault.encrypt(cpf, customer.id)
      )
    }
    return cpf
  }

  /**
   * Migração em lote: re-cifra os CPFs de formato antigo com o id da cliente
   * no contexto. Rodar (`npm run cpf:reencrypt`) ANTES de a política da chave
   * KMS passar a exigir `customer_id`. Devolve quantos foram migrados.
   */
  async upgradeLegacyCiphers(): Promise<number> {
    let migrated = 0
    for (const c of await this.customerRepository.findAll()) {
      if (c.cpfCipher && isLegacyCpfCipher(c.cpfCipher)) {
        await this.decryptOwnCpf(c.id)
        migrated++
      }
    }
    return migrated
  }
}
