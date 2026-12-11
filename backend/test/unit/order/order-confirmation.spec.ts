import {
  diffConfirmation,
  summarizeConfirmation
} from '@/modules/order/domain/services/order-confirmation'

const item = (id: string, quantity: number, unitPrice: string) => ({
  id,
  name: `Item ${id}`,
  quantity,
  unitPrice
})

describe('diffConfirmation', () => {
  it('sem mudança de preço changed é falso em todas as linhas', () => {
    const lines = diffConfirmation(
      [item('a', 1, '100.00'), item('b', 2, '50.00')],
      new Map([
        ['a', '100.00'],
        ['b', '50.00']
      ]),
      false
    )
    expect(lines.map((l) => l.changed)).toEqual([false, false])
    expect(summarizeConfirmation(lines).changed).toBe(false)
  })

  it('preço do modelo mudou marca a linha e o total', () => {
    const lines = diffConfirmation(
      [item('a', 1, '100.00'), item('b', 2, '50.00')],
      new Map([
        ['a', '120.00'],
        ['b', '50.00']
      ]),
      false
    )
    expect(lines[0]).toMatchObject({
      itemId: 'a',
      orderUnitPrice: '100.00',
      currentUnitPrice: '120.00',
      changed: true
    })
    expect(lines[1].changed).toBe(false)
    expect(summarizeConfirmation(lines)).toEqual({
      orderTotal: '200.00',
      currentTotal: '220.00',
      changed: true
    })
  })

  it('pedido migrado nunca marca mudança', () => {
    const lines = diffConfirmation(
      [item('a', 1, '100.00')],
      new Map([['a', '150.00']]),
      true
    )
    expect(lines[0].changed).toBe(false)
    expect(summarizeConfirmation(lines).changed).toBe(false)
  })

  it('totais consideram quantidade', () => {
    const lines = diffConfirmation(
      [item('a', 3, '10.10'), item('b', 2, '0.05')],
      new Map([
        ['a', '10.20'],
        ['b', '0.05']
      ]),
      false
    )
    expect(summarizeConfirmation(lines)).toEqual({
      orderTotal: '30.40',
      currentTotal: '30.70',
      changed: true
    })
  })
})

describe('diffConfirmation com promoção', () => {
  it('promoção mantida: preço atual é o do item, sem mudança nem esgotado', () => {
    const [l] = diffConfirmation(
      [{ ...item('a', 2, '80.00'), promotionState: 'KEPT' }],
      new Map([['a', '120.00']]),
      false
    )
    expect(l).toMatchObject({
      currentUnitPrice: '80.00',
      changed: false,
      limitExhausted: false
    })
  })

  it('promoção mantida com o base abaixo do promocional: vale o base, e a mudança acende', () => {
    const [l] = diffConfirmation(
      [{ ...item('a', 2, '80.00'), promotionState: 'KEPT' }],
      new Map([['a', '70.00']]),
      false
    )
    expect(l).toMatchObject({
      orderUnitPrice: '80.00',
      currentUnitPrice: '70.00',
      changed: true,
      limitExhausted: false
    })
  })

  it('limite esgotado: preço atual é o base, marcado e com mudança', () => {
    const [l] = diffConfirmation(
      [{ ...item('a', 2, '80.00'), promotionState: 'EXHAUSTED' }],
      new Map([['a', '120.00']]),
      false
    )
    expect(l).toMatchObject({
      currentUnitPrice: '120.00',
      changed: true,
      limitExhausted: true
    })
  })

  it('item sem promoção tem limitExhausted falso', () => {
    const [l] = diffConfirmation(
      [item('a', 1, '100.00')],
      new Map([['a', '100.00']]),
      false
    )
    expect(l.limitExhausted).toBe(false)
  })
})
