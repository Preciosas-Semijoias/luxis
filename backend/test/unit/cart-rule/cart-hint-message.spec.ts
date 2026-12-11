import { cartHintMessage } from '@/modules/cart-rule/domain/services/cart-hint-message'

describe('cartHintMessage (pt-BR)', () => {
  it.each([
    ['COUPON_UNKNOWN', 'Cupom não encontrado.'],
    ['COUPON_NOT_STARTED', 'Este cupom ainda não começou.'],
    ['COUPON_ENDED', 'Este cupom já venceu.'],
    ['COUPON_EXHAUSTED', 'Este cupom esgotou ou já foi usado por você.'],
    ['COUPON_NOT_ELIGIBLE', 'Este cupom não se aplica aos itens do carrinho.'],
    [
      'COUPON_NOT_FIRST_PURCHASE',
      'Este cupom vale só na primeira compra (entre na sua conta para usá-lo).'
    ]
  ] as const)('%s', (kind, text) => {
    expect(cartHintMessage({ ruleId: null, kind })).toBe(text)
  })

  it('faltas com valor e com peças', () => {
    expect(
      cartHintMessage({ ruleId: null, kind: 'MISSING_TOTAL', missingCents: 1 })
    ).toBe('Faltam R$ 0,01 para ganhar este desconto.')
    expect(
      cartHintMessage({
        ruleId: null,
        kind: 'MISSING_TOTAL',
        missingCents: 123456
      })
    ).toBe('Faltam R$ 1.234,56 para ganhar este desconto.')
    expect(
      cartHintMessage({ ruleId: null, kind: 'MISSING_ITEMS', missingItems: 1 })
    ).toBe('Falta 1 peça para ganhar este desconto.')
    expect(
      cartHintMessage({ ruleId: null, kind: 'MISSING_ITEMS', missingItems: 3 })
    ).toBe('Faltam 3 peças para ganhar este desconto.')
  })
})
