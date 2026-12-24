import { User } from '@/modules/user/domain/entities/user.entity'
import { Email } from '@/shared/common/value-object/email.vo'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { Residence } from '@/modules/user/domain/value-objects/residence.vo'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { Address } from '@/modules/user/domain/value-objects/address.vo'
import { FederativeUnit } from '@/modules/user/domain/enums/federative-unit.enum'
import { PostalCode } from '@/modules/user/domain/value-objects/postal-code.vo'
import { Country } from '@/modules/user/domain/enums/country.enum'

/**
 * O endereço é gravado em JSON. Linhas antigas são texto separado por vírgulas:
 * a leitura ancora no número, na UF e no CEP, porque rua, complemento e bairro
 * podem conter vírgula.
 */
const LEGACY_ADDRESS =
  /^(.*?), (\d+)(?:, (.*?))? - (.*), (.*) - ([A-Z]{2}), (\d{8}), ([^,]+)$/

function parseAddress(stored: string): Address {
  if (stored.startsWith('{')) {
    const a = JSON.parse(stored)
    return new Address(
      a.street,
      a.number,
      a.neighborhood,
      a.city,
      a.federativeUnit,
      new PostalCode(a.postalCode),
      a.country,
      a.complement
    )
  }
  const match = LEGACY_ADDRESS.exec(stored)
  if (!match) throw new Error('Invalid residence format')
  const [
    ,
    street,
    number,
    complement,
    neighborhood,
    city,
    state,
    postalCode,
    country
  ] = match
  return new Address(
    street.trim(),
    Number(number),
    neighborhood.trim(),
    city.trim(),
    state as FederativeUnit,
    new PostalCode(postalCode),
    country.trim() as Country,
    complement?.trim()
  )
}

function serializeAddress(address: Address): string {
  return JSON.stringify({
    street: address.street,
    number: address.number,
    complement: address.complement,
    neighborhood: address.neighborhood,
    city: address.city,
    federativeUnit: address.federativeUnit,
    postalCode: address.postalCode.getValue(),
    country: address.country
  })
}

export class UserMapper {
  static toDomain(entity: UserTypeOrmEntity): User {
    const residence = new Residence(parseAddress(entity.residence))

    return new User(
      entity.id,
      new Name(entity.name),
      new Name(entity.surname),
      new PhoneNumber(entity.phone),
      new Email(entity.email),
      new PasswordHash(entity.passwordHash),
      entity.role,
      residence,
      entity.status,
      entity.ordersOptIn ?? false,
      entity.lat ?? null,
      entity.lng ?? null,
      entity.lastOrderAt ?? null,
      entity.tokenVersion ?? 0
    )
  }

  static toTypeOrm(user: User): UserTypeOrmEntity {
    const entity = new UserTypeOrmEntity()
    entity.id = user.id
    entity.name = user.name.getValue()
    entity.surname = user.surname.getValue()
    entity.phone = user.phone.getValue()
    entity.email = user.email.getValue()
    entity.passwordHash = user.passwordHash.getValue()
    entity.role = user.role
    entity.residence = serializeAddress(user.residence.address)
    entity.status = user.status
    entity.ordersOptIn = user.ordersOptIn ?? false
    entity.lat = user.lat ?? null
    entity.lng = user.lng ?? null
    entity.lastOrderAt = user.lastOrderAt ?? null
    return entity
  }

  static toResponse(user: User): any {
    return {
      id: user.id,
      name: user.name.getValue(),
      surname: user.surname.getValue(),
      phone: user.phone.getValue(),
      email: user.email.getValue(),
      role: user.role,
      residence: user.residence.getValue(),
      status: user.status
    }
  }
}
