import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { Email } from '@/shared/common/value-object/email.vo'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PasswordHash } from '@/modules/user/domain/value-objects/password-hash.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { Residence } from '@/modules/user/domain/value-objects/residence.vo'
import { UUID } from 'crypto'
import { ApiHideProperty, ApiProperty } from '@nestjs/swagger'

export class User {
  @ApiProperty({
    description: 'The ID of the user',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String
  })
  public readonly id: UUID

  @ApiProperty({
    description: 'The first name of the user',
    example: 'John',
    type: Name
  })
  public name: Name

  @ApiProperty({
    description: 'The last name of the user',
    example: 'Doe',
    type: Name
  })
  public surname: Name

  @ApiProperty({
    description: 'The phone number of the user',
    example: '+5511999999999',
    type: PhoneNumber
  })
  public phone: PhoneNumber

  @ApiProperty({
    description: 'The email of the user',
    example: 'john.doe@example.com',
    type: Email
  })
  public email: Email

  /** Nunca sai em respostas da API: ver `toJSON`. */
  @ApiHideProperty()
  public passwordHash: PasswordHash

  @ApiProperty({
    description: 'The role of the user',
    enum: Role,
    example: Role.RESELLER
  })
  public role: Role

  @ApiProperty({
    description: 'The residence information of the user',
    example: {
      address: {
        street: 'Rua do Sistema',
        number: '1',
        neighborhood: 'Centro',
        city: 'São Paulo',
        federativeUnit: 'SP',
        postalCode: {
          value: '01001000'
        },
        country: 'Brasil',
        complement: 'Sistema'
      }
    },
    type: Residence
  })
  public residence: Residence

  @ApiProperty({
    description: 'The status of the user',
    enum: UserStatus,
    example: UserStatus.ACTIVE
  })
  public status: UserStatus

  @ApiProperty({
    description:
      'Reseller opted in to receive customer contacts from the site. Only the user and admins see it.',
    type: Boolean,
    required: false
  })
  public ordersOptIn?: boolean

  @ApiProperty({
    description:
      'Coarse latitude derived from the postal code (never public). Only the user and admins see it.',
    type: Number,
    nullable: true,
    required: false
  })
  public lat?: number | null

  @ApiProperty({
    description:
      'Coarse longitude derived from the postal code (never public). Only the user and admins see it.',
    type: Number,
    nullable: true,
    required: false
  })
  public lng?: number | null

  @ApiProperty({
    description: 'When the reseller last received an order (routing tiebreak)',
    type: String,
    format: 'date-time',
    nullable: true,
    required: false
  })
  public lastOrderAt?: Date | null

  /**
   * Versão exigida do JWT. Somente leitura no `save`: quem sobe é o
   * repositório (`bumpTokenVersion`). Fora das respostas: ver `toJSON`.
   */
  @ApiHideProperty()
  public tokenVersion: number

  constructor(
    id: UUID,
    name: Name,
    surname: Name,
    phone: PhoneNumber,
    email: Email,
    passwordHash: PasswordHash,
    role: Role,
    residence: Residence,
    status: UserStatus,
    ordersOptIn: boolean = false,
    lat: number | null = null,
    lng: number | null = null,
    lastOrderAt: Date | null = null,
    tokenVersion: number = 0
  ) {
    this.id = id
    this.name = name
    this.surname = surname
    this.phone = phone
    this.email = email
    this.passwordHash = passwordHash
    this.role = role
    this.residence = residence
    this.status = status
    this.ordersOptIn = ordersOptIn
    this.lat = lat
    this.lng = lng
    this.lastOrderAt = lastOrderAt
    this.tokenVersion = tokenVersion
  }

  /** Revendedora só recebe contatos se tiver opt-in E coordenadas. */
  hasLocation(): boolean {
    return (
      typeof this.lat === 'number' &&
      typeof this.lng === 'number' &&
      !Number.isNaN(this.lat) &&
      !Number.isNaN(this.lng)
    )
  }

  /** O hash da senha nunca é serializado (respostas da API, logs). */
  toJSON() {
    const {
      passwordHash: _passwordHash,
      tokenVersion: _tokenVersion,
      ...safe
    } = this
    return safe
  }
}
