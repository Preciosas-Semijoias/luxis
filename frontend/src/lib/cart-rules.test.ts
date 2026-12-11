import { describe, expect, it } from 'vitest'
import { cartRuleFixture } from '@/components/cart-rules/fixtures'
import {
  type CartRuleFormValues,
  cartRuleToValues,
  editLocks,
  emptyCartRuleValues,
  previewBundle,
  previewCart,
  toCreateDto,
  toUpdateDto
} from './cart-rules'

const base = (over: Partial<CartRuleFormValues>): CartRuleFormValues => ({
  ...emptyCartRuleValues(),
  name: 'x',
  startsAt: '2099-01-01T10:00',
  endsAt: '2099-02-01T10:00',
  ...over
})
const lines = (...l: [string, string][]) =>
  l.map(([price, quantity]) => ({ price, quantity }))

describe('previewCart', () => {
  it('percentual arredonda para baixo e respeita o teto', () => {
    const v = base({ value: '33.33', maxDiscount: '' })
    expect(previewCart(v, lines(['100', '1'])).discountCents).toBe(3333)
    const capped = base({ value: '50', maxDiscount: '20' })
    expect(previewCart(capped, lines(['100', '1'])).discountCents).toBe(2000)
  })
  it('valor em reais nunca passa do subtotal', () => {
    const v = base({ discountKind: 'AMOUNT', value: '500' })
    const r = previewCart(v, lines(['100', '1']))
    expect(r.discountCents).toBe(10000)
    expect(r.totalCents).toBe(0)
  })
  it('faixas por peças: vale a maior atingida; sem faixa atingida não há desconto', () => {
    const v = base({
      value: '5',
      tiersBy: 'ITEMS',
      tiers: [
        { min: '2', value: '5' },
        { min: '4', value: '10' }
      ]
    })
    expect(previewCart(v, lines(['100', '1'])).discountCents).toBe(0)
    expect(previewCart(v, lines(['100', '2'])).discountCents).toBe(1000)
    expect(previewCart(v, lines(['100', '4'])).discountCents).toBe(4000)
  })
  it('mínimos: abaixo do mínimo do pedido não há desconto', () => {
    const v = base({ value: '10', minOrderTotal: '300' })
    const r = previewCart(v, lines(['100', '1']))
    expect(r.discountCents).toBe(0)
    expect(r.reason).toBe('MIN_TOTAL')
  })
  it('compre 2 leve 1: a mais barata de cada grupo, e a sobra não entra', () => {
    const v = base({
      kind: 'BUY_X_GET_Y',
      buy: '2',
      get: '1',
      percentOff: '100'
    })
    expect(previewCart(v, lines(['100', '2'], ['50', '1'])).discountCents).toBe(
      5000
    )
    expect(previewCart(v, lines(['100', '2'])).discountCents).toBe(0)
    const half = { ...v, percentOff: '50' }
    expect(
      previewCart(half, lines(['100', '2'], ['50', '1'])).discountCents
    ).toBe(2500)
  })
})

describe('previewBundle', () => {
  it('soma dos preços atuais menos o preço do combo', () => {
    const v = base({
      kind: 'BUNDLE',
      bundlePrice: '250',
      bundleItems: [
        { productModelId: 'a', quantity: '1' },
        { productModelId: 'b', quantity: '2' }
      ]
    })
    const r = previewBundle(v, (id) => (id === 'a' ? '100.00' : '100'))
    expect(r.subtotalCents).toBe(30000)
    expect(r.discountCents).toBe(5000)
  })
})

describe('toCreateDto', () => {
  it('desconto de pedido com faixas por total e código em maiúsculas', () => {
    const dto = toCreateDto(
      base({
        code: ' natal10 ',
        value: '5,5',
        maxDiscount: '30',
        tiersBy: 'TOTAL',
        tiers: [{ min: '200', value: '10' }],
        maxUses: '50'
      })
    )
    expect(dto.code).toBe('NATAL10')
    expect(dto.scope).toEqual({ all: true })
    expect(dto.maxUses).toBe(50)
    expect(dto.perCustomerUses).toBeNull()
    expect(dto.params).toEqual({
      discountKind: 'PERCENT',
      value: '5.50',
      maxDiscount: '30.00',
      tiers: [{ by: 'TOTAL', min: '200.00', value: '10.00' }]
    })
  })
  it('compre X leve Y assume 100% e regra sem código é automática', () => {
    const dto = toCreateDto(base({ kind: 'BUY_X_GET_Y', percentOff: '' }))
    expect(dto.code).toBeNull()
    expect(dto.params).toEqual({ buy: 2, get: 1, percentOff: '100.00' })
  })
  it('combo manda itens com quantidade e o preço', () => {
    const dto = toCreateDto(
      base({
        kind: 'BUNDLE',
        scopeMode: 'SELECT',
        models: ['m1'],
        bundlePrice: '199,9',
        bundleItems: [{ productModelId: 'm1', quantity: '2' }]
      })
    )
    expect(dto.scope).toEqual({ models: ['m1'], categories: [] })
    expect(dto.params).toEqual({
      items: [{ productModelId: 'm1', quantity: 2 }],
      bundlePrice: '199.90'
    })
  })
})

describe('edição por estado', () => {
  const started = cartRuleFixture()
  const scheduled = cartRuleFixture({ startsAt: '2099-01-01T00:00:00.000Z' })
  it('antes do início tudo vale; depois, só nome, fim e aumento de limites', () => {
    expect(editLocks(scheduled)).toEqual({ structure: false, all: false })
    expect(editLocks(started)).toEqual({ structure: true, all: false })
    const values = {
      ...cartRuleToValues(started),
      name: ' Novo ',
      maxUses: '80'
    }
    const dto = toUpdateDto(values, started)
    expect(Object.keys(dto).sort()).toEqual(['endsAt', 'maxUses', 'name'])
    expect(dto.name).toBe('Novo')
    expect(dto.maxUses).toBe(80)
  })
  it('encerrada à mão: só o nome', () => {
    const ended = cartRuleFixture({ endedAt: '2026-12-05T00:00:00.000Z' })
    const dto = toUpdateDto({ ...cartRuleToValues(ended), name: 'Z' }, ended)
    expect(dto).toEqual({ name: 'Z' })
  })
  it('regra agendada manda o formulário todo', () => {
    const dto = toUpdateDto(cartRuleToValues(scheduled), scheduled)
    expect(dto.kind).toBe('ORDER_DISCOUNT')
    expect(dto.params).toEqual({ discountKind: 'PERCENT', value: '10.00' })
  })

  it('campanha: no create só se escolhida; no update só quando mudou (null desliga)', () => {
    expect('campaignId' in toCreateDto(cartRuleToValues(scheduled))).toBe(false)
    expect(
      toCreateDto({ ...cartRuleToValues(scheduled), campaignId: 'c1' })
        .campaignId
    ).toBe('c1')
    expect(
      'campaignId' in toUpdateDto(cartRuleToValues(scheduled), scheduled)
    ).toBe(false)
    expect(
      toUpdateDto(
        { ...cartRuleToValues(scheduled), campaignId: 'c1' },
        scheduled
      ).campaignId
    ).toBe('c1')
    const linked = cartRuleFixture({
      startsAt: '2099-01-01T00:00:00.000Z',
      campaignId: 'c1'
    })
    expect(
      toUpdateDto({ ...cartRuleToValues(linked), campaignId: '' }, linked)
        .campaignId
    ).toBeNull()
    // iniciada: leva a campanha junto de nome/fim
    expect(
      toUpdateDto({ ...cartRuleToValues(started), campaignId: 'c2' }, started)
        .campaignId
    ).toBe('c2')
  })
})
