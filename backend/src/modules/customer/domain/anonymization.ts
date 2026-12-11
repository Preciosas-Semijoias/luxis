import { createHash, UUID } from 'crypto'
import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'

/** Nome que fica na linha de quem apagou a conta (ADR-4c). */
export const ANONYMIZED_NAME = 'Cliente removida'
/**
 * `customers.phone` é NOT NULL: o "telefone nulo" do ADR-4c vira um marcador
 * que passa no VO de telefone (10 a 13 dígitos) e nunca é um número real:
 * começa com `00` (DDD inexistente) e tem 13 dígitos. O miolo deriva do id da
 * cliente (MD5, só para espalhar: não é segredo nem identifica ninguém), então
 * linhas anonimizadas não compartilham o mesmo valor. A migração
 * `1789080700000` aplica a mesma regra em SQL às linhas já anonimizadas.
 */
export function anonymizedPhoneFor(id: string): string {
  const n = BigInt(
    `0x${createHash('md5').update(id).digest('hex').slice(0, 10)}`
  )
  return `00${(n % 100_000_000_000n).toString().padStart(11, '0')}`
}

/** O telefone é um marcador de anonimização (`00` + 11 dígitos)? */
export function isAnonymizedPhone(phone: string): boolean {
  return /^00\d{11}$/.test(phone)
}

/**
 * Cliente anonimizada como o domínio a enxerga. O nome "Cliente removida" não
 * passa na validação do `Name` (minúscula depois do primeiro termo), por isso
 * é montado sem validar: o valor é constante e nunca vem de entrada externa.
 */
export function anonymizedCustomer(id: UUID): Customer {
  const name = Object.assign(Object.create(Name.prototype), {
    value: ANONYMIZED_NAME
  }) as Name
  return new Customer(id, name, new PhoneNumber(anonymizedPhoneFor(id)), {
    status: CustomerStatus.DELETED
  })
}
