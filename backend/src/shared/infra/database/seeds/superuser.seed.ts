import { User } from '@/modules/user/domain/entities/user.entity'
import { Injectable, Inject, ForbiddenException } from '@nestjs/common'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { Email } from '@/shared/common/value-object/email.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { Residence } from '@/modules/user/domain/value-objects/residence.vo'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { AppConfigService } from '@/shared/config/app-config.service'
import { Address } from '@/modules/user/domain/value-objects/address.vo'
import { FederativeUnit } from '@/modules/user/domain/enums/federative-unit.enum'
import { Country } from '@/modules/user/domain/enums/country.enum'
import { PostalCode } from '@/modules/user/domain/value-objects/postal-code.vo'
import { Password } from '@/modules/user/domain/value-objects/password.vo'
import { UUID } from 'crypto'

@Injectable()
export class SuperuserSeed {
  constructor(
    @Inject('UserRepository')
    private readonly userRepository: UserRepository,
    private readonly appConfigService: AppConfigService
  ) {}

  async run(): Promise<{ id: UUID; email: string }> {
    if (
      !this.appConfigService.getSuperuserEmail() ||
      !this.appConfigService.getSuperuserName() ||
      !this.appConfigService.getSuperuserSurName() ||
      !this.appConfigService.getSuperuserPassword() ||
      !this.appConfigService.getSuperuserPhone()
    ) {
      throw new ForbiddenException('Superuser configuration is missing')
    }

    const superuserEmail = new Email(this.appConfigService.getSuperuserEmail()!)
    const password = new Password(this.appConfigService.getSuperuserPassword()!)
    const passwordHash = await PasswordHash.generate(password)
    const defaultAddress = new Address(
      'Rua do Sistema',
      1,
      'Centro',
      'São Paulo',
      FederativeUnit.SP,
      new PostalCode('01001000'),
      Country.BRAZIL,
      'Sistema'
    )
    const existingUser = await this.userRepository.findByEmail(superuserEmail)

    if (existingUser) {
      existingUser.name = new Name(this.appConfigService.getSuperuserName()!)
      existingUser.surname = new Name(
        this.appConfigService.getSuperuserSurName()!
      )
      existingUser.email = superuserEmail
      existingUser.phone = new PhoneNumber(
        this.appConfigService.getSuperuserPhone()!
      )
      existingUser.passwordHash = passwordHash
      existingUser.role = Role.ADMIN
      existingUser.status = UserStatus.ACTIVE
      existingUser.residence = new Residence(defaultAddress)

      const updatedUser = await this.userRepository.update(existingUser)
      await this.userRepository.bumpTokenVersion(existingUser.id)

      return { id: updatedUser.id, email: updatedUser.email.getValue() }
    }

    const user = await this.userRepository.create(
      new User(
        crypto.randomUUID(),
        new Name(this.appConfigService.getSuperuserName()!),
        new Name(this.appConfigService.getSuperuserSurName()!),
        new PhoneNumber(this.appConfigService.getSuperuserPhone()!),
        superuserEmail,
        passwordHash,
        Role.ADMIN,
        new Residence(defaultAddress),
        UserStatus.ACTIVE
      )
    )

    return { id: user.id, email: user.email.getValue() }
  }
}
