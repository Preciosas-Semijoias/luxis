import { User } from '@/modules/user/domain/entities/user.entity'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { Address } from '@/modules/user/domain/value-objects/address.vo'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { Password } from '@/modules/user/domain/value-objects/password.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { PostalCode } from '@/modules/user/domain/value-objects/postal-code.vo'
import { Residence } from '@/modules/user/domain/value-objects/residence.vo'
import { UpdateUserDto } from '@/modules/user/application/dtos/update-user.dto'
import { UserLocationService } from '@/modules/user/application/services/user-location.service'
import { Email } from '@/shared/common/value-object/email.vo'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import {
  Injectable,
  Inject,
  NotFoundException,
  UnauthorizedException
} from '@nestjs/common'
import { UUID } from 'crypto'

@Injectable()
export class UpdateUserUseCase {
  constructor(
    @Inject('UserRepository')
    private readonly userRepo: UserRepository,
    private readonly locationService: UserLocationService
  ) {}

  async execute(
    id: UUID,
    input: UpdateUserDto,
    user: UserPayload
  ): Promise<User> {
    let userData = await this.userRepo.findById(id)
    if (!userData) {
      throw new NotFoundException('User not found')
    }

    if (user.role === Role.RESELLER && user.id !== userData.id) {
      throw new UnauthorizedException(
        'You do not have permission to perform this action'
      )
    }

    const address = new Address(
      input.street ?? userData.residence.address.street,
      input.number ?? userData.residence.address.number,
      input.neighborhood ?? userData.residence.address.neighborhood,
      input.city ?? userData.residence.address.city,
      input.federativeUnit ?? userData.residence.address.federativeUnit,
      input.postalCode
        ? new PostalCode(input.postalCode)
        : userData.residence.address.postalCode,
      input.country ?? userData.residence.address.country,
      input.complement ?? userData.residence.address.complement
    )

    const residence = new Residence(address)

    // CEP novo: as coordenadas antigas não valem mais. Revendedora é
    // geocodificada (falha não bloqueia: ficam nulas); os demais perfis não
    // guardam localização. Sem mudança de CEP, preserva (inclusive o ajuste
    // manual da administração).
    const postalChanged =
      address.postalCode.getValue() !==
      userData.residence.address.postalCode.getValue()
    let lat = userData.lat ?? null
    let lng = userData.lng ?? null
    if (postalChanged) {
      const resolved =
        userData.role === Role.RESELLER
          ? await this.locationService.resolve(address.postalCode)
          : { lat: null, lng: null }
      lat = resolved.lat
      lng = resolved.lng
    }
    userData! = new User(
      id,
      input.name ? new Name(input.name) : userData.name,
      input.surname ? new Name(input.surname) : userData.surname,
      input.phone ? new PhoneNumber(input.phone) : userData.phone,
      input.email ? new Email(input.email) : userData.email,
      input.password
        ? PasswordHash.generate(new Password(input.password))
        : userData.passwordHash,
      userData.role,
      residence ?? userData.residence,
      userData.status,
      userData.ordersOptIn ?? false,
      lat,
      lng,
      userData.lastOrderAt ?? null
    )
    return await this.userRepo.update(userData)
  }
}
