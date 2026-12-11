import { describe, expect, it } from 'vitest'
import {
  checkPassword,
  formatCep,
  formatCpf,
  formatPhone,
  isValidCep,
  isValidCpf,
  isValidPhone,
  onlyDigits
} from './br-validators'

describe('CPF', () => {
  it('valida pelos dígitos verificadores (com ou sem máscara)', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true)
    expect(isValidCpf('52998224725')).toBe(true)
  })

  it.each([
    '529.982.247-24',
    '11111111111',
    '00000000000',
    '1234567890',
    '123456789012',
    '',
    'abc'
  ])('rejeita %j', (cpf) => {
    expect(isValidCpf(cpf)).toBe(false)
  })

  it('aplica a máscara enquanto digita', () => {
    expect(formatCpf('5')).toBe('5')
    expect(formatCpf('52998')).toBe('529.98')
    expect(formatCpf('5299822472')).toBe('529.982.247-2')
    expect(formatCpf('52998224725999')).toBe('529.982.247-25')
  })
})

describe('telefone BR', () => {
  it('aceita DDD + 10 ou 11 dígitos', () => {
    expect(isValidPhone('(11) 98765-4321')).toBe(true)
    expect(isValidPhone('(11) 3456-7890')).toBe(true)
  })

  it.each(['98765-4321', '(11) 9876-43', '(00) 98765-4321', ''])(
    'rejeita %j',
    (tel) => {
      expect(isValidPhone(tel)).toBe(false)
    }
  )

  it('mascara fixo e celular', () => {
    expect(formatPhone('1')).toBe('(1')
    expect(formatPhone('11987')).toBe('(11) 987')
    expect(formatPhone('1198765432')).toBe('(11) 9876-5432')
    expect(formatPhone('11987654321')).toBe('(11) 98765-4321')
    expect(formatPhone('119876543219999')).toBe('(11) 98765-4321')
  })
})

describe('CEP', () => {
  it('exige 8 dígitos', () => {
    expect(isValidCep('01310-100')).toBe(true)
    expect(isValidCep('01310100')).toBe(true)
    expect(isValidCep('0131010')).toBe(false)
    expect(isValidCep('')).toBe(false)
  })

  it('mascara', () => {
    expect(formatCep('01310')).toBe('01310')
    expect(formatCep('013101')).toBe('01310-1')
    expect(formatCep('01310100999')).toBe('01310-100')
  })
})

describe('política de senha', () => {
  it('lista cada regra', () => {
    expect(checkPassword('abc')).toEqual({
      length: false,
      lower: true,
      upper: false,
      number: false,
      ok: false
    })
    expect(checkPassword('Abcdefghi1').ok).toBe(true)
    expect(checkPassword('abcdefghij1').upper).toBe(false)
    expect(checkPassword(`Aa1${'x'.repeat(130)}`).length).toBe(false)
  })

  it('onlyDigits', () => {
    expect(onlyDigits('(11) 9-8')).toBe('1198')
  })
})
