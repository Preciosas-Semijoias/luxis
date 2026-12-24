import { UserMapper } from '@/shared/infra/persistence/typeorm/user/mappers/user.mapper'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { Address } from '@/modules/user/domain/value-objects/address.vo'
import { PostalCode } from '@/modules/user/domain/value-objects/postal-code.vo'
import { Residence } from '@/modules/user/domain/value-objects/residence.vo'
import { FederativeUnit } from '@/modules/user/domain/enums/federative-unit.enum'
import { Country } from '@/modules/user/domain/enums/country.enum'

const row = (residence: string): UserTypeOrmEntity =>
  Object.assign(new UserTypeOrmEntity(), {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Maria',
    surname: 'Silva',
    phone: '+5511999999999',
    email: 'maria@example.com',
    passwordHash: '0'.repeat(64),
    role: Role.RESELLER,
    status: UserStatus.PENDING,
    residence
  })

const address = (over: Partial<Address> = {}) => {
  const a = {
    street: 'Rua das Flores',
    number: 10,
    neighborhood: 'Centro',
    city: 'São Paulo',
    federativeUnit: FederativeUnit.SP,
    postalCode: new PostalCode('01001000'),
    country: Country.BRAZIL,
    complement: undefined as string | undefined,
    ...over
  }
  return new Address(
    a.street,
    a.number,
    a.neighborhood,
    a.city,
    a.federativeUnit,
    a.postalCode,
    a.country,
    a.complement
  )
}

const roundTrip = (a: Address) => {
  const user = UserMapper.toDomain(row(new Residence(address()).getValue()))
  user.residence = new Residence(a)
  const stored = UserMapper.toTypeOrm(user).residence
  return UserMapper.toDomain(row(stored)).residence.address
}

describe('UserMapper: endereço', () => {
  it('preserva vírgulas e " - " em qualquer campo', () => {
    const read = roundTrip(
      address({
        street: 'Rua A, B, C',
        complement: 'Bloco 2 - fundos, casa 3',
        neighborhood: 'Vila X - Norte, 2',
        city: 'Santa Rita, d’Oeste'
      })
    )
    expect(read.street).toBe('Rua A, B, C')
    expect(read.complement).toBe('Bloco 2 - fundos, casa 3')
    expect(read.neighborhood).toBe('Vila X - Norte, 2')
    expect(read.city).toBe('Santa Rita, d’Oeste')
    expect(read.number).toBe(10)
  })

  it('continua lendo o formato antigo em texto', () => {
    const read = UserMapper.toDomain(
      row(new Residence(address({ complement: 'Apto 1' })).getValue())
    ).residence.address
    expect(read.complement).toBe('Apto 1')
    expect(read.neighborhood).toBe('Centro')
    expect(read.city).toBe('São Paulo')
  })

  it('lê linha antiga com vírgula na rua ou no complemento', () => {
    const read = UserMapper.toDomain(
      row(
        new Residence(
          address({ street: 'Rua A, B, C', complement: 'casa 1, fundos' })
        ).getValue()
      )
    ).residence.address
    expect(read.street).toBe('Rua A, B, C')
    expect(read.complement).toBe('casa 1, fundos')
    expect(read.number).toBe(10)
  })
})
