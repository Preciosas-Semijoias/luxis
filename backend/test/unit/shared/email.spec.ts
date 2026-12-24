import { Email } from '@/shared/common/value-object/email.vo'

describe('Email da equipe', () => {
  it.each([
    'nome@dominio.com',
    'nome@dominio.com.br',
    'nome@loja.store',
    'nome@marca.photography',
    'nome+pedidos@dominio.com',
    'nome.sobrenome@sub.dominio.io'
  ])('aceita %s', (valor) => {
    expect(new Email(valor).getValue()).toBe(valor)
  })

  it.each([
    '',
    'nome',
    'nome@',
    '@dominio.com',
    'nome@dominio',
    'no me@dominio.com',
    'nome@dominio..com'
  ])('recusa "%s"', (valor) => {
    expect(() => new Email(valor)).toThrow('E-mail inválido')
  })

  it('não trava com um texto longo sem arroba', () => {
    const inicio = Date.now()
    expect(() => new Email(`${'a'.repeat(28)}!`)).toThrow('E-mail inválido')
    expect(Date.now() - inicio).toBeLessThan(200)
  })
})
