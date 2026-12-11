import { randomUUID, UUID } from 'crypto'
import { Logger } from '@nestjs/common'
import { ConfirmOrderDto } from '@/modules/order/application/dtos/order.dto'
import { ConfirmOrderUseCase } from '@/modules/order/application/use-cases/confirm-order.use-case'
import { PreviewOrderConfirmationUseCase } from '@/modules/order/application/use-cases/preview-order-confirmation.use-case'
import * as allocate from '@/modules/cart-rule/domain/services/allocate-discount'
import { CartRuleKind } from '@/modules/cart-rule/domain/cart-rule.types'
import type { ActiveCartRule } from '@/modules/cart-rule/domain/repositories/cart-rule.repository'
import { OrderAppliedRule } from '@/modules/order/domain/entities/order-applied-rule.entity'
import { OrderItem } from '@/modules/order/domain/entities/order-item.entity'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'
import { OrderStatus } from '@/modules/order/domain/enums/order-status.enum'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import {
  activeRule,
  amountOff,
  bxgy,
  percentOff
} from './order-cart-rules.helpers'
import { makeOrder } from './order-fixtures'

jest.mock('@/modules/cart-rule/domain/services/allocate-discount', () => {
  const actual = jest.requireActual(
    '@/modules/cart-rule/domain/services/allocate-discount'
  )
  return { ...actual, splitAcrossUnits: jest.fn(actual.splitAcrossUnits) }
})

const id = () => randomUUID() as UUID
const cents = (m: Map<UUID, string>): number =>
  [...m.values()].reduce((s, p) => s + Math.round(Number(p) * 100), 0)

describe('ConfirmOrderUseCase com regras de carrinho', () => {
  const admin = makeUser(Role.ADMIN)
  const modelA = id()
  const modelB = id()
  const itemA = id()
  const itemB = id()
  const pieces = Array.from({ length: 5 }, () => id())
  const pieceB = id()

  const item = (
    itemId: UUID,
    model: UUID,
    qty: number,
    price: string,
    discount = '0.00'
  ) =>
    new OrderItem(
      itemId,
      model,
      qty,
      price,
      OrderItemAvailability.HAVE,
      0,
      null,
      null,
      null,
      discount
    )

  const dto = (
    qtyA: number,
    over: Partial<ConfirmOrderDto> = {},
    withB = true
  ): ConfirmOrderDto =>
    Object.assign(new ConfirmOrderDto(), {
      pieces: [
        { itemId: itemA, productIds: pieces.slice(0, qtyA) },
        ...(withB ? [{ itemId: itemB, productIds: [pieceB] }] : [])
      ],
      priceMode: 'CURRENT',
      saleDate: new Date('2026-12-06'),
      paymentMethod: PaymentMethod.PIX,
      numberInstallments: 1,
      installmentsInterval: 0,
      ...over
    })

  /** Pedido: A (qtyA × 100,00 por padrão) e B (1 × 50,01) com as regras dadas. */
  function build(opts: {
    rules: ActiveCartRule[]
    itemDiscount?: [string, string]
    /** Desconto gravado de cada regra do pedido (padrão 1,00). */
    ruleDiscount?: string
    qtyA?: number
    priceA?: string
    withB?: boolean
    consume?: (ruleId: UUID) => boolean
    saleFails?: boolean
  }) {
    const withB = opts.withB ?? true
    const qtyA = opts.qtyA ?? 3
    const items = [
      item(
        itemA,
        modelA,
        qtyA,
        opts.priceA ?? '100.00',
        opts.itemDiscount?.[0]
      ),
      ...(withB
        ? [item(itemB, modelB, 1, '50.01', opts.itemDiscount?.[1])]
        : [])
    ]
    const base = makeOrder({
      resellerId: null,
      status: OrderStatus.CONTACTED,
      items,
      appliedRules: opts.rules.map(
        (r) =>
          new OrderAppliedRule(
            r.code,
            r.name,
            opts.ruleDiscount ?? '1.00',
            r.id,
            `row-${r.id}`
          )
      )
    })
    let status = base.status
    const orders = {
      findById: jest
        .fn()
        .mockImplementation(async () =>
          Object.assign(Object.create(base), { status })
        ),
      findProductModelIds: jest
        .fn()
        .mockResolvedValue(
          new Map<string, string>([
            ...pieces.map((p) => [p, modelA] as [string, string]),
            [pieceB, modelB]
          ])
        ),
      findModelCategories: jest.fn().mockResolvedValue(
        new Map<string, string>([
          [modelA, id()],
          [modelB, id()]
        ])
      ),
      confirm: jest.fn().mockImplementation(async (_i, from) => {
        if (status !== from) return null
        status = OrderStatus.CONFIRMED
        return base
      }),
      revertConfirmation: jest.fn().mockImplementation(async (_i, prev) => {
        status = prev
        return true
      }),
      saveConfirmedOutcome: jest.fn().mockResolvedValue(undefined)
    }
    const pricing = {
      currentPrices: jest.fn().mockResolvedValue(
        new Map<string, string>([
          [modelA, opts.priceA ?? '100.00'],
          [modelB, '50.01']
        ])
      )
    }
    const promotions = {
      findTargetUsage: jest.fn().mockResolvedValue([]),
      consume: jest.fn(),
      release: jest.fn()
    }
    const cartRules = {
      findByIds: jest.fn().mockResolvedValue(opts.rules),
      consumeAtomic: jest
        .fn()
        .mockImplementation(
          async (ruleId: UUID) => opts.consume?.(ruleId) ?? true
        ),
      releaseAtomic: jest.fn().mockResolvedValue(undefined)
    }
    const createSale = {
      execute: opts.saleFails
        ? jest.fn().mockRejectedValue(new Error('venda falhou'))
        : jest.fn().mockResolvedValue({ id: 'sale-1' })
    }
    const updateStatus = { execute: jest.fn() }
    const useCase = new ConfirmOrderUseCase(
      orders as never,
      pricing as never,
      createSale as never,
      updateStatus as never,
      promotions as never,
      cartRules as never
    )
    const preview = new PreviewOrderConfirmationUseCase(
      {
        findDetail: jest.fn().mockResolvedValue({
          order: base,
          itemNames: { [modelA]: 'A', [modelB]: 'B' }
        }),
        findModelCategories: orders.findModelCategories
      } as never,
      pricing as never,
      promotions as never,
      cartRules as never
    )
    const sold = (): Map<UUID, string> =>
      createSale.execute.mock.calls[0][2].appliedPrices
    return { useCase, preview, orders, cartRules, createSale, sold }
  }

  it('confirmação total com cupom: soma das peças == total recalculado, em centavos exatos e ímpares', async () => {
    const coupon = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.01'), {
      code: 'CUPOM',
      maxUses: 5
    })
    const t = build({ rules: [coupon] })
    await expect(t.useCase.execute(admin, 'x', dto(3))).resolves.toEqual({
      saleId: 'sale-1'
    })
    // 3 × 100,00 + 50,01 − 10,01 = 340,00
    expect(cents(t.sold())).toBe(34000)
    expect(t.sold().size).toBe(4)
    expect(t.cartRules.consumeAtomic).toHaveBeenCalledTimes(1)
    expect(t.cartRules.consumeAtomic.mock.calls[0].slice(0, 2)).toEqual([
      coupon.id,
      expect.any(String)
    ])
    expect(t.cartRules.consumeAtomic.mock.calls[0][3]).toBe('10.01')
    // nenhuma peça fica acima do preço da linha nem abaixo de zero
    for (const p of t.sold().values())
      expect(Number(p)).toBeGreaterThanOrEqual(0)
  })

  it('regra sem limite também grava o resgate (informativo) e rateia', async () => {
    const auto = activeRule(CartRuleKind.ORDER_DISCOUNT, percentOff('10.00'))
    const t = build({ rules: [auto], withB: false })
    await t.useCase.execute(admin, 'x', dto(3, {}, false))
    expect(t.cartRules.consumeAtomic).toHaveBeenCalledTimes(1)
    expect(t.cartRules.consumeAtomic.mock.calls[0][0]).toBe(auto.id)
    expect(cents(t.sold())).toBe(27000)
  })

  it('primeira compra já consumida por outro pedido aberto da cliente: perde o desconto na confirmação', async () => {
    const first = activeRule(CartRuleKind.ORDER_DISCOUNT, percentOff('10.00'), {
      firstPurchaseOnly: true
    })
    const t = build({
      rules: [first],
      withB: false,
      consume: () => false
    })
    await t.useCase.execute(admin, 'x', dto(3, {}, false))
    expect(cents(t.sold())).toBe(30000)
    // nada consumido, nada a devolver
    expect(t.cartRules.releaseAtomic).not.toHaveBeenCalled()
  })

  it('KEEP_ORDER: o desconto de cada regra vem de allocateDiscount e a soma das regras fecha com o do item', async () => {
    const rules = [1, 2, 3].map(() =>
      activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('1.00'))
    )
    const t = build({
      rules,
      withB: false,
      qtyA: 3,
      itemDiscount: ['3.00', '0.00']
    })
    // retira 1 das 3 peças: sobram 2,00 de desconto (dividido nas 3 regras)
    await t.useCase.execute(
      admin,
      'x',
      dto(
        2,
        {
          priceMode: 'KEEP_ORDER',
          keepPriceReason: 'combinado agora',
          retired: [{ itemId: itemA, quantity: 1 }]
        },
        false
      )
    )
    const ruleRows = t.orders.saveConfirmedOutcome.mock.calls[0][2] as {
      id: string
      discount: string
    }[]
    const sum = ruleRows.reduce(
      (x, r) => x + Math.round(Number(r.discount) * 100),
      0
    )
    expect(sum).toBe(200)
    const itemRows = t.orders.saveConfirmedOutcome.mock.calls[0][1] as {
      discount: string
    }[]
    expect(
      itemRows.reduce((x, r) => x + Math.round(Number(r.discount) * 100), 0)
    ).toBe(200)
  })

  it('parcial: a faixa por peças desfeita derruba a regra, sem consumir, total sem desconto', async () => {
    const tier = activeRule(
      CartRuleKind.ORDER_DISCOUNT,
      percentOff('0.00', [{ by: 'ITEMS', min: '4', value: '10.00' }]),
      { code: 'FAIXA', maxUses: 3 }
    )
    const t = build({ rules: [tier], qtyA: 3 })
    // 4 peças no pedido; 1 retirada de A deixa 3
    await t.useCase.execute(
      admin,
      'x',
      dto(2, { retired: [{ itemId: itemA, quantity: 1 }] })
    )
    expect(t.cartRules.consumeAtomic).not.toHaveBeenCalled()
    expect(cents(t.sold())).toBe(2 * 10000 + 5001)
  })

  it('parcial: compre 2 leve 1 que não fecha o grupo perde o desconto', async () => {
    const r = activeRule(CartRuleKind.BUY_X_GET_Y, bxgy(2, 1), { maxUses: 9 })
    const t = build({ rules: [r], withB: false })
    await t.useCase.execute(
      admin,
      'x',
      dto(2, { retired: [{ itemId: itemA, quantity: 1 }] }, false)
    )
    expect(t.cartRules.consumeAtomic).not.toHaveBeenCalled()
    expect(cents(t.sold())).toBe(20000)
  })

  it('compre 2 leve 1 com grupo cheio: o desconto é rateado pelas peças da linha e a soma bate', async () => {
    const r = activeRule(CartRuleKind.BUY_X_GET_Y, bxgy(2, 1), { maxUses: 9 })
    const t = build({ rules: [r], withB: false })
    await t.useCase.execute(admin, 'x', dto(3, {}, false))
    expect(cents(t.sold())).toBe(20000)
    expect([...t.sold().values()].sort()).toEqual(['66.66', '66.67', '66.67'])
  })

  it('cupom esgotado antes da confirmação: consume falso, sem desconto, venda segue pelo preço cheio', async () => {
    const coupon = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      code: 'CUPOM',
      maxUses: 1
    })
    const t = build({ rules: [coupon], consume: () => false })
    await t.useCase.execute(admin, 'x', dto(3))
    expect(cents(t.sold())).toBe(30000 + 5001)
    expect(t.cartRules.releaseAtomic).not.toHaveBeenCalled()
  })

  it('recusa por limite que troca o conjunto devolve o uso da regra já consumida', async () => {
    const a = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      priority: 1,
      maxUses: 9
    })
    const c = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('50.00'), {
      priority: 2,
      code: 'C',
      maxUses: 1
    })
    const n = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('30.00'), {
      priority: 3,
      stackable: false
    })
    const t = build({
      rules: [a, c, n],
      consume: (rid) => rid !== c.id,
      withB: false
    })
    await t.useCase.execute(admin, 'x', dto(3, {}, false))
    // a+c (60) vencia n (30); sem c, a (10) perde para n (30): a devolve o uso
    expect(cents(t.sold())).toBe(30000 - 3000)
    expect(t.cartRules.releaseAtomic).toHaveBeenCalledWith(
      a.id,
      expect.any(String)
    )
  })

  it('KEEP_ORDER (admin) mantém o desconto gravado mesmo sem limite e não falha', async () => {
    const coupon = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.01'), {
      code: 'CUPOM',
      maxUses: 1
    })
    const t = build({
      rules: [coupon],
      itemDiscount: ['10.01', '0.00'],
      consume: () => false
    })
    await t.useCase.execute(
      admin,
      'x',
      dto(3, { priceMode: 'KEEP_ORDER', keepPriceReason: 'combinado agora' })
    )
    expect(t.cartRules.consumeAtomic).toHaveBeenCalledTimes(1)
    // desconto gravado da linha A, rateado: 3,34 + 3,34 + 3,33
    expect(cents(t.sold())).toBe(30000 + 5001 - 1001)
    expect([...t.sold().values()].slice(0, 3)).toEqual([
      '96.66',
      '96.66',
      '96.67'
    ])
  })

  it('falha ao criar a venda devolve o uso das regras consumidas e reverte a confirmação', async () => {
    const coupon = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      code: 'CUPOM',
      maxUses: 1
    })
    const t = build({ rules: [coupon], saleFails: true })
    await expect(t.useCase.execute(admin, 'x', dto(3))).rejects.toThrow(
      'venda falhou'
    )
    expect(t.orders.revertConfirmation).toHaveBeenCalledTimes(1)
    expect(t.cartRules.releaseAtomic).toHaveBeenCalledWith(
      coupon.id,
      expect.any(String)
    )
  })

  it('falha ao devolver o uso é logada e o erro original sobe', async () => {
    const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation()
    const coupon = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      code: 'CUPOM',
      maxUses: 1
    })
    const t = build({ rules: [coupon], saleFails: true })
    t.cartRules.releaseAtomic.mockRejectedValue(new Error('release caiu'))
    await expect(t.useCase.execute(admin, 'x', dto(3))).rejects.toThrow(
      'venda falhou'
    )
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('rateio inconsistente (peças não somam o total) não cria venda e devolve o uso', async () => {
    const coupon = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      code: 'CUPOM',
      maxUses: 1
    })
    // desconto gravado maior que a peça: a conferência barra antes da venda
    const t = build({
      rules: [coupon],
      itemDiscount: ['900.00', '0.00'],
      consume: () => true
    })
    await expect(
      t.useCase.execute(
        admin,
        'x',
        dto(3, { priceMode: 'KEEP_ORDER', keepPriceReason: 'combinado agora' })
      )
    ).rejects.toThrow(/acima do preço/)
    expect(t.createSale.execute).not.toHaveBeenCalled()
    expect(t.cartRules.releaseAtomic).toHaveBeenCalled()
    expect(t.orders.revertConfirmation).toHaveBeenCalled()
  })

  it('conferência real: rateio que não fecha com o total do motor não cria venda, reverte e devolve o uso', async () => {
    const coupon = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      code: 'CUPOM',
      maxUses: 1
    })
    const t = build({ rules: [coupon], withB: false })
    // rateio defeituoso: parcelas somam 3,00 em vez de 10,00
    ;(allocate.splitAcrossUnits as jest.Mock).mockReturnValueOnce([
      100, 100, 100
    ])
    await expect(
      t.useCase.execute(admin, 'x', dto(3, {}, false))
    ).rejects.toThrow(/Rateio inconsistente/)
    expect(t.createSale.execute).not.toHaveBeenCalled()
    expect(t.orders.saveConfirmedOutcome).not.toHaveBeenCalled()
    expect(t.orders.revertConfirmation).toHaveBeenCalledTimes(1)
    expect(t.cartRules.releaseAtomic).toHaveBeenCalledWith(
      coupon.id,
      expect.any(String)
    )
  })

  it('KEEP_ORDER: conferência contra o gravado menos as parcelas retiradas, e o confirmado sai antes da venda', async () => {
    const coupon = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.01'), {
      code: 'CUPOM',
      maxUses: 1
    })
    const t = build({
      rules: [coupon],
      itemDiscount: ['10.01', '0.00'],
      ruleDiscount: '10.01'
    })
    await t.useCase.execute(
      admin,
      'x',
      dto(2, {
        priceMode: 'KEEP_ORDER',
        keepPriceReason: 'combinado agora',
        retired: [{ itemId: itemA, quantity: 1 }]
      })
    )
    // 10,01 em 3 peças = 3,34 + 3,34 + 3,33; sai a última: ficam 6,68
    expect(cents(t.sold())).toBe(20000 + 5001 - 668)
    const [, items, rules] = t.orders.saveConfirmedOutcome.mock.calls[0]
    expect(items).toEqual([
      { itemId: itemA, discount: '6.68' },
      { itemId: itemB, discount: '0.00' }
    ])
    expect(rules).toHaveLength(1)
    expect(rules[0].id).toBe(`row-${coupon.id}`)
    // a regra gravada vale 10,01 (= item): fica o que ficou no item
    expect(rules[0].discount).toBe('6.68')
    expect(
      t.orders.saveConfirmedOutcome.mock.invocationCallOrder[0]
    ).toBeLessThan(t.createSale.execute.mock.invocationCallOrder[0])
  })

  it('grava o desconto confirmado por item e por regra (a perdida fica em zero)', async () => {
    const kept = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      name: 'Fica'
    })
    const lost = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('5.00'), {
      name: 'Perde',
      code: 'P',
      maxUses: 1
    })
    const t = build({
      rules: [kept, lost],
      consume: (rid) => rid !== lost.id,
      withB: false
    })
    await t.useCase.execute(admin, 'x', dto(3, {}, false))
    const [, items, rules] = t.orders.saveConfirmedOutcome.mock.calls[0]
    expect(items).toEqual([{ itemId: itemA, discount: '10.00' }])
    expect(
      Object.fromEntries(
        rules.map((r: { id: string; discount: string }) => [r.id, r.discount])
      )
    ).toEqual({ [`row-${kept.id}`]: '10.00', [`row-${lost.id}`]: '0.00' })
  })

  it('regra A consumida e B recusada: A fica (sem devolução), B perde, contadores coerentes', async () => {
    const a = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      priority: 1,
      maxUses: 9
    })
    const b = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('20.00'), {
      priority: 2,
      code: 'B',
      maxUses: 1
    })
    const t = build({
      rules: [a, b],
      consume: (rid) => rid !== b.id,
      withB: false
    })
    await t.useCase.execute(admin, 'x', dto(3, {}, false))
    expect(cents(t.sold())).toBe(30000 - 1000)
    // A consumida uma vez, B tentada e recusada (sem resgate), nada devolvido
    const consumedIds = t.cartRules.consumeAtomic.mock.calls.map((c) => c[0])
    expect(consumedIds.filter((x) => x === a.id)).toHaveLength(1)
    expect(consumedIds.filter((x) => x === b.id)).toHaveLength(1)
    expect(t.cartRules.releaseAtomic).not.toHaveBeenCalled()
  })

  it('consume de B lançando erro: só A (já consumida) é devolvida', async () => {
    const a = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('10.00'), {
      priority: 1,
      maxUses: 9
    })
    const b = activeRule(CartRuleKind.ORDER_DISCOUNT, amountOff('20.00'), {
      priority: 2,
      code: 'B',
      maxUses: 1
    })
    const t = build({
      rules: [a, b],
      consume: (rid) => {
        if (rid === b.id) throw new Error('banco caiu')
        return true
      },
      withB: false
    })
    await expect(
      t.useCase.execute(admin, 'x', dto(3, {}, false))
    ).rejects.toThrow('banco caiu')
    expect(t.createSale.execute).not.toHaveBeenCalled()
    expect(t.orders.revertConfirmation).toHaveBeenCalledTimes(1)
    expect(t.cartRules.releaseAtomic).toHaveBeenCalledTimes(1)
    expect(t.cartRules.releaseAtomic).toHaveBeenCalledWith(
      a.id,
      expect.any(String)
    )
  })

  it('pedido legado, sem regras: não toca no repositório de regras e os preços são os de sempre', async () => {
    const t = build({ rules: [] })
    await t.useCase.execute(admin, 'x', dto(3))
    expect(t.cartRules.findByIds).not.toHaveBeenCalled()
    expect(cents(t.sold())).toBe(30000 + 5001)
  })

  describe('prévia', () => {
    it('mostra regras aplicadas, desconto por item e total, sem consumir', async () => {
      const coupon = activeRule(
        CartRuleKind.ORDER_DISCOUNT,
        amountOff('10.01'),
        {
          code: 'CUPOM',
          name: 'Cupom 10',
          maxUses: 5
        }
      )
      const t = build({ rules: [coupon], itemDiscount: ['8.58', '1.43'] })
      const out = await t.preview.execute(admin, 'x')
      expect(out.appliedRules).toEqual([
        { code: 'CUPOM', name: 'Cupom 10', discount: '10.01' }
      ])
      expect(out.ruleLost).toEqual([])
      expect(out.lines.map((l) => l.discount)).toEqual(['8.58', '1.43'])
      expect(out.lines.map((l) => l.orderDiscount)).toEqual(['8.58', '1.43'])
      expect(out.orderTotal).toBe('340.00')
      expect(out.currentTotal).toBe('340.00')
      expect(out.changed).toBe(false)
      expect(t.cartRules.consumeAtomic).not.toHaveBeenCalled()
    })

    it('cupom esgotado: ruleLost com motivo, sem desconto e changed', async () => {
      const coupon = activeRule(
        CartRuleKind.ORDER_DISCOUNT,
        amountOff('10.00'),
        {
          code: 'CUPOM',
          name: 'Cupom',
          maxUses: 1,
          usesConsumed: 1
        }
      )
      const t = build({ rules: [coupon], itemDiscount: ['10.00', '0.00'] })
      const out = await t.preview.execute(admin, 'x')
      expect(out.ruleLost).toEqual([
        { code: 'CUPOM', name: 'Cupom', kind: 'LIMIT_EXHAUSTED' }
      ])
      expect(out.appliedRules).toEqual([])
      expect(out.currentTotal).toBe('350.01')
      expect(out.orderTotal).toBe('340.01')
      expect(out.changed).toBe(true)
    })

    it('uso por cliente excedido: CUSTOMER_LIMIT', async () => {
      const coupon = activeRule(
        CartRuleKind.ORDER_DISCOUNT,
        amountOff('10.00'),
        {
          code: 'CUPOM',
          name: 'Cupom',
          perCustomerUses: 1,
          customerRedemptions: 1
        }
      )
      const t = build({ rules: [coupon], itemDiscount: ['10.00', '0.00'] })
      const out = await t.preview.execute(admin, 'x')
      expect(out.ruleLost[0].kind).toBe('CUSTOMER_LIMIT')
    })

    it('pedido sem regras: campos novos vazios', async () => {
      const t = build({ rules: [] })
      const out = await t.preview.execute(admin, 'x')
      expect(out.appliedRules).toEqual([])
      expect(out.ruleLost).toEqual([])
      expect(out.lines.every((l) => l.discount === '0.00')).toBe(true)
    })
  })
})
