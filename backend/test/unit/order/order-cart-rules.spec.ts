import { randomUUID, UUID } from 'crypto'
import { CartRuleKind } from '@/modules/cart-rule/domain/cart-rule.types'
import { OrderAppliedRule } from '@/modules/order/domain/entities/order-applied-rule.entity'
import {
  evaluateOrderRules,
  previewGate,
  type RuleLine
} from '@/modules/order/domain/services/order-cart-rules'
import {
  activeRule,
  amountOff,
  bundleOf,
  bxgy,
  percentOff
} from './order-cart-rules.helpers'

const id = () => randomUUID() as UUID
const customerId = id()
const modelA = id()
const modelB = id()
const category = id()

const line = (
  itemId: string,
  productModelId: UUID,
  units: number,
  unitCents: number,
  promoted = false
): RuleLine => ({
  itemId,
  productModelId,
  categoryId: category,
  units,
  unitCents,
  promoted
})
const stored = (r: { id: UUID; name: string; code: string | null }) =>
  new OrderAppliedRule(r.code, r.name, '0.00', r.id)
const kinds = (o: { lost: { kind: string }[] }) => o.lost.map((l) => l.kind)

describe('evaluateOrderRules', () => {
  it('regra vencida por tempo e encerrada à mão continua valendo para o pedido', async () => {
    const r = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      endsAt: new Date('2020-01-02T00:00:00Z'),
      startsAt: new Date('2020-01-01T00:00:00Z'),
      endedAt: new Date('2020-01-01T12:00:00Z')
    })
    const out = await evaluateOrderRules({
      lines: [line('i1', modelA, 2, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(out.totalDiscountCents).toBe(1000)
    expect(out.lost).toEqual([])
    expect(out.discountByItem.get('i1')).toBe(1000)
  })

  it('cupom (regra com código) é avaliado pelo código gravado', async () => {
    const r = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      code: 'XPTO',
      maxUses: 5
    })
    const out = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(out.totalDiscountCents).toBe(1000)
  })

  it('parcial que quebra o mínimo de peças: regra sai com CONDITION_NOT_MET', async () => {
    const r = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      minItems: 3
    })
    const out = await evaluateOrderRules({
      lines: [line('i1', modelA, 2, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(out.totalDiscountCents).toBe(0)
    expect(kinds(out)).toEqual(['CONDITION_NOT_MET'])
    expect(out.lost[0].ruleId).toBe(r.id)
  })

  it('parcial que quebra o valor mínimo: regra sai', async () => {
    const r = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      minOrderTotal: '300.00'
    })
    const out = await evaluateOrderRules({
      lines: [line('i1', modelA, 2, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(kinds(out)).toEqual(['CONDITION_NOT_MET'])
  })

  it('parcial que desfaz a faixa de peças: sem faixa atingida, regra sai; faixa menor ainda vale', async () => {
    const r = activeRule(
      CartRuleKind.ORDER_DISCOUNT,
      percentOff('0.00', [
        { by: 'ITEMS', min: '2', value: '10.00' },
        { by: 'ITEMS', min: '5', value: '20.00' }
      ])
    )
    const all = await evaluateOrderRules({
      lines: [line('i1', modelA, 5, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(all.totalDiscountCents).toBe(10000) // 20% de 500
    const some = await evaluateOrderRules({
      lines: [line('i1', modelA, 3, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(some.totalDiscountCents).toBe(3000) // cai para 10%
    const none = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(none.totalDiscountCents).toBe(0)
    expect(kinds(none)).toEqual(['CONDITION_NOT_MET'])
  })

  it('compre 2 leve 1: parcial que não fecha o grupo perde a regra; com grupo cheio mantém', async () => {
    const r = activeRule(CartRuleKind.BUY_X_GET_Y, bxgy(2, 1))
    const full = await evaluateOrderRules({
      lines: [line('i1', modelA, 3, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(full.totalDiscountCents).toBe(10000)
    const partial = await evaluateOrderRules({
      lines: [line('i1', modelA, 2, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(partial.totalDiscountCents).toBe(0)
    expect(kinds(partial)).toEqual(['CONDITION_NOT_MET'])
  })

  it('combo que deixa de fechar com a peça retirada perde a regra', async () => {
    const r = activeRule(
      CartRuleKind.BUNDLE,
      bundleOf(
        [
          { productModelId: modelA, quantity: 1 },
          { productModelId: modelB, quantity: 1 }
        ],
        '120.00'
      )
    )
    const full = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000), line('i2', modelB, 1, 5000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(full.totalDiscountCents).toBe(3000)
    const partial = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(partial.totalDiscountCents).toBe(0)
    expect(kinds(partial)).toEqual(['CONDITION_NOT_MET'])
  })

  it('limite total esgotado: LIMIT_EXHAUSTED, sem desconto; por cliente: CUSTOMER_LIMIT', async () => {
    const exhausted = activeRule(
      CartRuleKind.ORDER_DISCOUNT,
      amountOff('10.00'),
      { code: 'A', maxUses: 1, usesConsumed: 1 }
    )
    const o1 = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(exhausted)],
      rules: [exhausted],
      customerId,
      gate: previewGate
    })
    expect(o1.totalDiscountCents).toBe(0)
    expect(kinds(o1)).toEqual(['LIMIT_EXHAUSTED'])

    const perCustomer = activeRule(
      CartRuleKind.ORDER_DISCOUNT,
      amountOff('10.00'),
      { code: 'B', perCustomerUses: 1, customerRedemptions: 1 }
    )
    const o2 = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(perCustomer)],
      rules: [perCustomer],
      customerId,
      gate: previewGate
    })
    expect(kinds(o2)).toEqual(['CUSTOMER_LIMIT'])
  })

  it('recusa por limite recalcula sem a regra: a outra regra somável passa a valer sobre o valor cheio', async () => {
    const a = activeRule(CartRuleKind.ORDER_DISCOUNT, percentOff('10.00'), {
      priority: 1
    })
    const b = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      priority: 2,
      code: 'B',
      maxUses: 1,
      usesConsumed: 1
    })
    const out = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(a), stored(b)],
      rules: [a, b],
      customerId,
      gate: previewGate
    })
    expect(out.applied.map((x) => x.rule.id)).toEqual([a.id])
    expect(out.totalDiscountCents).toBe(1000)
    expect(kinds(out)).toEqual(['LIMIT_EXHAUSTED'])
  })

  it('regra apagada depois do pedido (sem id) sai como RULE_UNAVAILABLE', async () => {
    const out = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [new OrderAppliedRule('X', 'Apagada', '5.00', null)],
      rules: [],
      customerId,
      gate: previewGate
    })
    expect(kinds(out)).toEqual(['RULE_UNAVAILABLE'])
    expect(out.totalDiscountCents).toBe(0)
  })

  it('primeira compra continua valendo (extensão)', async () => {
    const r = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      firstPurchaseOnly: true
    })
    const out = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(out.totalDiscountCents).toBe(1000)
  })

  it('exclusividade não é reavaliada: cliente que saiu da lista depois do pedido mantém a regra', async () => {
    const r = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      code: 'VIP',
      eligibleCustomerIds: [id()]
    })
    const out = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(out.totalDiscountCents).toBe(1000)
    expect(out.lost).toEqual([])
  })

  it('primeira compra já consumida pela cliente: CUSTOMER_LIMIT (sem limite por cliente configurado)', async () => {
    const r = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      firstPurchaseOnly: true,
      customerRedemptions: 1
    })
    const out = await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate: previewGate
    })
    expect(out.totalDiscountCents).toBe(0)
    expect(kinds(out)).toEqual(['CUSTOMER_LIMIT'])
  })

  it('regra sem limite também passa pelo gate (consumo/resgate informativo)', async () => {
    const r = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'))
    const gate = jest.fn().mockResolvedValue(null)
    await evaluateOrderRules({
      lines: [line('i1', modelA, 1, 10000)],
      stored: [stored(r)],
      rules: [r],
      customerId,
      gate
    })
    expect(gate).toHaveBeenCalledTimes(1)
  })
})
