import { User } from '@/modules/user/domain/entities/user.entity'
import { Country } from '@/modules/user/domain/enums/country.enum'
import { FederativeUnit } from '@/modules/user/domain/enums/federative-unit.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { Address } from '@/modules/user/domain/value-objects/address.vo'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { PostalCode } from '@/modules/user/domain/value-objects/postal-code.vo'
import { Residence } from '@/modules/user/domain/value-objects/residence.vo'
import { Email } from '@/shared/common/value-object/email.vo'

const HASH = new PasswordHash('0'.repeat(64))

const user = new User(
  'f07b1624-2939-4951-a809-957e2637576c',
  new Name('John'),
  new Name('Doe'),
  new PhoneNumber('12912345678'),
  new Email('john.doe@example.com'),
  HASH,
  Role.ADMIN,
  new Residence(
    new Address(
      'Main St',
      123,
      'Apt 4B',
      'São Paulo',
      FederativeUnit.SP,
      new PostalCode('12345678'),
      Country.BRAZIL
    )
  ),
  UserStatus.ACTIVE
)

describe('User Entity', () => {
  it('should create a user with correct properties', () => {
    expect(user.id).toBe('f07b1624-2939-4951-a809-957e2637576c')
    expect(user.name.getValue()).toBe(new Name('John').getValue())
    expect(user.surname.getValue()).toBe(new Name('Doe').getValue())
    expect(user.phone.getValue()).toBe(
      new PhoneNumber('12912345678').getValue()
    )
    expect(user.email.getValue()).toBe(
      new Email('john.doe@example.com').getValue()
    )
    expect(user.passwordHash.getValue()).toBe(HASH.getValue())
    expect(user.role).toBe(Role.ADMIN)
    expect(user.residence.getValue()).toBe(
      new Residence(
        new Address(
          'Main St',
          123,
          'Apt 4B',
          'São Paulo',
          FederativeUnit.SP,
          new PostalCode('12345678'),
          Country.BRAZIL
        )
      ).getValue()
    )
    expect(user.status).toBe(UserStatus.ACTIVE)
  })

  it('should allow changing the name fields (if not readonly)', () => {
    user.name = new Name('Gabe')
    expect(user.name.getValue()).toBe('Gabe')
  })

  it('nunca serializa o hash da senha', () => {
    const json = JSON.parse(JSON.stringify(user))
    expect(json).not.toHaveProperty('passwordHash')
    expect(JSON.stringify(user)).not.toContain(user.passwordHash.getValue())
    expect(json.email).toBeDefined()
  })
})
