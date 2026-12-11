import { Customer } from '@/modules/customer/domain/entities/customer.entity'
import { anonymizedCustomer } from '@/modules/customer/domain/anonymization'
import { CustomerStatus } from '@/modules/customer/domain/enums/customer-status.enum'
import { Email } from '@/modules/customer/domain/value-objects/email.vo'
import { Name } from '@/modules/user/domain/value-objects/name.vo'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'
import { CustomerTypeOrmEntity } from '@/shared/infra/persistence/typeorm/customer/customer.typeorm.entity'

export class CustomerMapper {
  static toDomain(entity: CustomerTypeOrmEntity): Customer {
    // linha anonimizada: nome/telefone neutros que não passam nos VOs de entrada
    if (entity.status === CustomerStatus.DELETED) {
      return anonymizedCustomer(entity.id)
    }
    return new Customer(
      entity.id,
      new Name(entity.name),
      new PhoneNumber(entity.phone),
      {
        // e-mail já foi normalizado na gravação; não revalida legados
        email: entity.email ? new Email(entity.email) : null,
        cpfHash: entity.cpfHash,
        cpfCipher: entity.cpfCipher,
        cpfMask: entity.cpfMask,
        cep: entity.cep,
        lat: entity.lat,
        lng: entity.lng,
        cognitoSub: entity.cognitoSub,
        marketingConsent: entity.marketingConsent ?? false,
        marketingConsentAt: entity.marketingConsentAt,
        termsAcceptedAt: entity.termsAcceptedAt,
        termsVersion: entity.termsVersion,
        status: (entity.status as CustomerStatus) ?? CustomerStatus.LEGACY
      }
    )
  }

  static toTypeOrm(customer: Customer): CustomerTypeOrmEntity {
    const entity = new CustomerTypeOrmEntity()
    entity.id = customer.id
    entity.name = customer.name.getValue()
    entity.phone = customer.phone.getValue()
    entity.email = customer.email ?? null
    entity.cpfHash = customer.cpfHash ?? null
    entity.cpfCipher = customer.cpfCipher ?? null
    entity.cpfMask = customer.cpfMask ?? null
    entity.cep = customer.cep ?? null
    entity.lat = customer.lat ?? null
    entity.lng = customer.lng ?? null
    entity.cognitoSub = customer.cognitoSub ?? null
    entity.marketingConsent = customer.marketingConsent ?? false
    entity.marketingConsentAt = customer.marketingConsentAt ?? null
    entity.termsAcceptedAt = customer.termsAcceptedAt ?? null
    entity.termsVersion = customer.termsVersion ?? null
    entity.status = customer.status
    return entity
  }
}
