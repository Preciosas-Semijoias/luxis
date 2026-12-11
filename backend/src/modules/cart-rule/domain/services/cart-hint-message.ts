import type { CartHint } from '@/modules/cart-rule/domain/cart-rule.types'

const brl = (cents: number): string =>
  `R$ ${(cents / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`

/** Texto pt-BR (site só pt-BR) de cada dica da cotação e do 409 do checkout. */
export function cartHintMessage(hint: CartHint): string {
  switch (hint.kind) {
    case 'MISSING_TOTAL':
      return `Faltam ${brl(hint.missingCents ?? 0)} para ganhar este desconto.`
    case 'MISSING_ITEMS': {
      const n = hint.missingItems ?? 0
      return n === 1
        ? 'Falta 1 peça para ganhar este desconto.'
        : `Faltam ${n} peças para ganhar este desconto.`
    }
    case 'COUPON_UNKNOWN':
      return 'Cupom não encontrado.'
    case 'COUPON_NOT_STARTED':
      return 'Este cupom ainda não começou.'
    case 'COUPON_ENDED':
      return 'Este cupom já venceu.'
    case 'COUPON_EXHAUSTED':
      return 'Este cupom esgotou ou já foi usado por você.'
    case 'COUPON_NOT_ELIGIBLE':
      return 'Este cupom não se aplica aos itens do carrinho.'
    case 'COUPON_NOT_FIRST_PURCHASE':
      return 'Este cupom vale só na primeira compra (entre na sua conta para usá-lo).'
  }
}
