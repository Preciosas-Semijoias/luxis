import { createHash } from 'crypto'
import { orderItemsKey } from '@/modules/order/domain/services/order-idempotency'

describe('orderItemsKey', () => {
  it('a ordem dos itens não muda a chave', () => {
    const a = { productModelId: 'a', quantity: 2 }
    const b = { productModelId: 'b', quantity: 1 }
    expect(orderItemsKey([a, b])).toBe(orderItemsKey([b, a]))
  })

  it('quantidades diferentes geram chaves diferentes', () => {
    expect(orderItemsKey([{ productModelId: 'a', quantity: 1 }])).not.toBe(
      orderItemsKey([{ productModelId: 'a', quantity: 2 }])
    )
  })

  it('um item de quantidade 1 gera md5 de "id:1" (compatível com a migração)', () => {
    const id = '3f2b8a7e-0000-4000-8000-000000000001'
    expect(orderItemsKey([{ productModelId: id, quantity: 1 }])).toBe(
      createHash('md5').update(`${id}:1`).digest('hex')
    )
  })

  it('linha sem promoção mantém a chave de antes (promotionId nulo ou ausente)', () => {
    const id = '3f2b8a7e-0000-4000-8000-000000000001'
    expect(
      orderItemsKey([{ productModelId: id, quantity: 1, promotionId: null }])
    ).toBe(createHash('md5').update(`${id}:1`).digest('hex'))
  })

  it('mudar a promoção muda a chave; a ordem continua não importando', () => {
    const regular = { productModelId: 'a', quantity: 3, promotionId: null }
    const promo = { productModelId: 'a', quantity: 2, promotionId: 'p1' }
    const other = { productModelId: 'a', quantity: 2, promotionId: 'p2' }
    expect(orderItemsKey([promo, regular])).toBe(
      orderItemsKey([regular, promo])
    )
    expect(orderItemsKey([promo, regular])).not.toBe(
      orderItemsKey([other, regular])
    )
    expect(orderItemsKey([promo, regular])).not.toBe(
      orderItemsKey([{ ...regular, quantity: 5 }])
    )
  })

  describe('cupom e regras aplicadas', () => {
    const line = { productModelId: 'a', quantity: 1 }
    const id = 'a'
    it('sem cupom e sem regras a chave é a de antes (compatível com a migração)', () => {
      expect(orderItemsKey([line], { couponCode: null, ruleIds: [] })).toBe(
        orderItemsKey([line])
      )
      expect(orderItemsKey([line], {})).toBe(
        createHash('md5').update(`${id}:1`).digest('hex')
      )
    })

    it('o código do cupom entra na chave, sem diferenciar maiúsculas nem espaços', () => {
      const base = orderItemsKey([line])
      const a = orderItemsKey([line], { couponCode: 'xpto' })
      expect(a).not.toBe(base)
      expect(orderItemsKey([line], { couponCode: ' XPTO ' })).toBe(a)
      expect(orderItemsKey([line], { couponCode: 'OUTRO' })).not.toBe(a)
    })

    it('os ids das regras aplicadas entram na chave, em qualquer ordem', () => {
      const base = orderItemsKey([line])
      const ab = orderItemsKey([line], { ruleIds: ['r1', 'r2'] })
      expect(ab).not.toBe(base)
      expect(orderItemsKey([line], { ruleIds: ['r2', 'r1'] })).toBe(ab)
      expect(orderItemsKey([line], { ruleIds: ['r1'] })).not.toBe(ab)
    })
  })
})
