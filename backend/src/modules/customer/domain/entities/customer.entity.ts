import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { Email } from '@/modules/customer/domain/value-objects/email.vo'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { UUID } from 'crypto'
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'

/** Dados de conta (todos opcionais: clientes antigas não têm nenhum). */
export interface CustomerAccountData {
  email?: Email | null
  cpfHash?: string | null
  cpfCipher?: string | null
  cpfMask?: string | null
  cep?: string | null
  lat?: number | null
  lng?: number | null
  cognitoSub?: string | null
  marketingConsent?: boolean
  marketingConsentAt?: Date | null
  termsAcceptedAt?: Date | null
  termsVersion?: string | null
  status?: CustomerStatus
}

/**
 * Campos internos: ficam NÃO enumeráveis para nunca saírem em JSON, spread ou
 * Object.assign (respostas HTTP serializam a entidade direto). Só `email`,
 * `cpfMask` e `status` são públicos (respostas internas/admin).
 */
const INTERNAL_FIELDS = [
  'cpfHash',
  'cpfCipher',
  'cep',
  'lat',
  'lng',
  'cognitoSub',
  'marketingConsent',
  'marketingConsentAt',
  'termsAcceptedAt',
  'termsVersion'
] as const

export class Customer {
  @ApiProperty({
    description: 'The ID of the customer',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: String
  })
  public readonly id: UUID

  @ApiProperty({
    description: 'The name of the customer',
    example: 'John Doe',
    type: Name
  })
  public name: Name

  @ApiProperty({
    description: 'The phone number of the customer',
    example: '+5511999999999',
    type: PhoneNumber
  })
  public phone: PhoneNumber

  @ApiPropertyOptional({
    description: 'E-mail da conta (ausente em clientes antigas)',
    type: String,
    example: 'maria@exemplo.com'
  })
  public email?: string

  @ApiPropertyOptional({
    description: 'CPF mascarado (só os 2 últimos dígitos)',
    type: String,
    example: '***.***.***-25'
  })
  public cpfMask?: string

  @ApiPropertyOptional({
    description: 'Situação da cliente',
    enum: CustomerStatus,
    example: CustomerStatus.LEGACY
  })
  public status: CustomerStatus

  // Internos (não enumeráveis, ver INTERNAL_FIELDS)
  public cpfHash?: string
  public cpfCipher?: string
  public cep?: string
  public lat?: number
  public lng?: number
  public cognitoSub?: string
  public marketingConsent: boolean
  public marketingConsentAt?: Date
  public termsAcceptedAt?: Date
  public termsVersion?: string

  constructor(
    id: UUID,
    name: Name,
    phone: PhoneNumber,
    account: CustomerAccountData = {}
  ) {
    this.id = id
    this.name = name
    this.phone = phone
    this.status = account.status ?? CustomerStatus.LEGACY
    if (account.email) this.email = account.email.getValue()
    if (account.cpfMask) this.cpfMask = account.cpfMask

    const internos: Record<(typeof INTERNAL_FIELDS)[number], unknown> = {
      cpfHash: account.cpfHash ?? undefined,
      cpfCipher: account.cpfCipher ?? undefined,
      cep: account.cep ?? undefined,
      lat: account.lat ?? undefined,
      lng: account.lng ?? undefined,
      cognitoSub: account.cognitoSub ?? undefined,
      marketingConsent: account.marketingConsent ?? false,
      marketingConsentAt: account.marketingConsentAt ?? undefined,
      termsAcceptedAt: account.termsAcceptedAt ?? undefined,
      termsVersion: account.termsVersion ?? undefined
    }
    for (const campo of INTERNAL_FIELDS) {
      Object.defineProperty(this, campo, {
        value: internos[campo],
        enumerable: false,
        writable: true,
        configurable: true
      })
    }
  }

  /** Dados de conta atuais (para copiar a cliente preservando tudo). */
  toAccountData(): CustomerAccountData {
    return {
      email: this.email ? new Email(this.email) : null,
      cpfHash: this.cpfHash,
      cpfCipher: this.cpfCipher,
      cpfMask: this.cpfMask,
      cep: this.cep,
      lat: this.lat,
      lng: this.lng,
      cognitoSub: this.cognitoSub,
      marketingConsent: this.marketingConsent,
      marketingConsentAt: this.marketingConsentAt,
      termsAcceptedAt: this.termsAcceptedAt,
      termsVersion: this.termsVersion,
      status: this.status
    }
  }

  /** Nova instância com nome/telefone trocados e a conta preservada. */
  withContact(name: Name, phone: PhoneNumber): Customer {
    return new Customer(this.id, name, phone, this.toAccountData())
  }
}
