import { normalizeCep } from '@/shared/infra/geocoding/cep'

describe('normalizeCep', () => {
  it('aceita 12345-678 e 12345678', () => {
    expect(normalizeCep('01310-100')).toBe('01310100')
    expect(normalizeCep('01310100')).toBe('01310100')
    expect(normalizeCep(' 01310-100 ')).toBe('01310100')
  })

  it.each([
    '',
    '1234567',
    '123456789',
    '0131-0100',
    '01310 100',
    'abcdefgh',
    '0131010a',
    '01.310-100'
  ])('rejeita %p', (valor) => {
    expect(normalizeCep(valor)).toBeNull()
  })

  it('rejeita valores que não são texto', () => {
    expect(normalizeCep(undefined as unknown as string)).toBeNull()
    expect(normalizeCep(null as unknown as string)).toBeNull()
  })
})
