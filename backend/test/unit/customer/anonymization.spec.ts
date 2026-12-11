import { randomUUID } from 'crypto'
import {
  anonymizedCustomer,
  anonymizedPhoneFor,
  isAnonymizedPhone
} from '@/modules/customer/domain/anonymization'
import { PhoneNumber } from '@/modules/user/domain/value-objects/phone-number.vo'

describe('telefone de cliente anonimizada', () => {
  it('é determinístico, por cliente, e passa no VO de telefone', () => {
    const id = randomUUID()
    const fone = anonymizedPhoneFor(id)
    expect(anonymizedPhoneFor(id)).toBe(fone)
    expect(isAnonymizedPhone(fone)).toBe(true)
    expect(() => new PhoneNumber(fone)).not.toThrow()
    expect(anonymizedCustomer(id).phone.getValue()).toBe(fone)
  })

  it('não colide entre clientes e nunca parece número real (começa com 00)', () => {
    const fones = new Set(
      Array.from({ length: 500 }, () => anonymizedPhoneFor(randomUUID()))
    )
    expect(fones.size).toBe(500)
    for (const f of fones) expect(f).toMatch(/^00\d{11}$/)
  })

  it('número real e o antigo valor compartilhado não são marcadores', () => {
    expect(isAnonymizedPhone('11987654321')).toBe(false)
    expect(isAnonymizedPhone('5511987654321')).toBe(false)
    expect(isAnonymizedPhone('00000000000')).toBe(false)
  })
})
