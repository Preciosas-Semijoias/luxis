import { randomUUID } from 'crypto'
import { User } from '@/modules/user/domain/entities/user.entity'
import { Country } from '@/modules/user/domain/enums/country.enum'
import { FederativeUnit } from '@/modules/user/domain/enums/federative-unit.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { Address } from '@/modules/user/domain/value-objects/address.vo'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { Password } from '@/modules/user/domain/value-objects/password.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { PostalCode } from '@/modules/user/domain/value-objects/postal-code.vo'
import { Residence } from '@/modules/user/domain/value-objects/residence.vo'
import { Email } from '@/shared/common/value-object/email.vo'

let seq = 0
const HASH = PasswordHash.generate(new Password('Password123*'))

/** Usuário de domínio sintético (CEP fictício) para os testes. */
export function makeDomainUser(
  role: Role = Role.RESELLER,
  extra: Partial<{
    postalCode: string
    ordersOptIn: boolean
    lat: number | null
    lng: number | null
    lastOrderAt: Date | null
  }> = {}
): User {
  return new User(
    randomUUID(),
    new Name('Maria'),
    new Name('Teste'),
    new PhoneNumber('11999999999'),
    // Atenção: o regex do VO Email tem backtracking exponencial com UUID e TLD > 3
    new Email(`revendedora${seq++}@preciosas.dev`),
    HASH,
    role,
    new Residence(
      new Address(
        'Rua Fixture',
        10,
        'Centro',
        'Cidade Teste',
        FederativeUnit.SP,
        new PostalCode(extra.postalCode ?? '01001000'),
        Country.BRAZIL
      )
    ),
    UserStatus.ACTIVE,
    extra.ordersOptIn ?? false,
    extra.lat ?? null,
    extra.lng ?? null,
    extra.lastOrderAt ?? null
  )
}
