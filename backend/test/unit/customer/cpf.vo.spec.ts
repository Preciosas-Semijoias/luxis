import { BadRequestException } from '@nestjs/common'
import { Cpf } from '@/modules/customer/domain/value-objects/cpf.vo'
import { Email } from '@/modules/customer/domain/value-objects/email.vo'

// CPF sintético com dígitos verificadores corretos (não é de pessoa real).
const VALIDO = '529.982.247-25'
const VALIDO_DIGITOS = '52998224725'

describe('Cpf', () => {
  it('normaliza para só dígitos', () => {
    expect(new Cpf(VALIDO).getValue()).toBe(VALIDO_DIGITOS)
    expect(new Cpf(' 529 982 247 25 ').getValue()).toBe(VALIDO_DIGITOS)
  })

  it('máscara expõe só os 2 últimos dígitos', () => {
    expect(new Cpf(VALIDO).mask()).toBe('***.***.***-25')
  })

  it.each([
    ['dígito verificador errado', '52998224726'],
    ['primeiro dígito errado', '52998224735'],
    ['repetidos', '11111111111'],
    ['zeros', '00000000000'],
    ['curto', '5299822472'],
    ['longo', '529982247255'],
    ['vazio', ''],
    ['letras', 'abcdefghijk']
  ])('rejeita %s', (_nome, valor) => {
    expect(() => new Cpf(valor)).toThrow(BadRequestException)
  })

  it('isValid não lança', () => {
    expect(Cpf.isValid(VALIDO)).toBe(true)
    expect(Cpf.isValid('123')).toBe(false)
  })

  it('o erro nunca ecoa o CPF informado', () => {
    let erro: unknown
    try {
      new Cpf('52998224726')
    } catch (e) {
      erro = e
    }
    expect(erro).toBeInstanceOf(BadRequestException)
    expect(
      JSON.stringify((erro as BadRequestException).getResponse())
    ).not.toContain('5299822472')
  })
})

describe('Email', () => {
  it('normaliza para minúsculas e apara espaços', () => {
    expect(new Email('  Maria.Silva@Exemplo.COM ').getValue()).toBe(
      'maria.silva@exemplo.com'
    )
  })

  it.each(['semarroba', 'a@b', '@x.com', 'a b@x.com', 'a@@x.com', ''])(
    'rejeita %p',
    (valor) => {
      expect(() => new Email(valor)).toThrow(BadRequestException)
    }
  )
})
