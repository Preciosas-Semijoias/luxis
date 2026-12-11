import type { UUID } from 'crypto'
import {
  type BuyXGetYParams,
  CartRuleKind,
  type EngineContext,
  type EngineLine,
  type EngineRule
} from '@/modules/cart-rule/domain/cart-rule.types'
import { evaluateCart } from '@/modules/cart-rule/domain/services/cart-rule-engine'

const id = (s: string) => s as UUID
const MA = id('model-a')
const MB = id('model-b')
const CA = id('cat-a')
const now = new Date('2026-06-15T12:00:00Z')

const line = (o: Partial<EngineLine> & { index: number }): EngineLine => ({
  productModelId: MA,
  categoryId: CA,
  quantity: 1,
  unitCents: 10000,
  promoted: false,
  ...o
})

let seq = 0
function rule(
  params: Partial<BuyXGetYParams> & { buy: number; get: number },
  o: Partial<EngineRule> = {}
): EngineRule {
  seq += 1
  return {
    id: id(`bxgy-${seq}`),
    kind: CartRuleKind.BUY_X_GET_Y,
    code: null,
    startsAt: new Date('2026-06-01T00:00:00Z'),
    endsAt: new Date('2026-07-01T00:00:00Z'),
    endedAt: null,
    scope: { models: [], categories: [], all: true },
    excludePromoted: false,
    stackable: true,
    priority: 100,
    createdAt: new Date('2026-05-01T00:00:00Z'),
    firstPurchaseOnly: false,
    minOrderTotal: null,
    minItems: null,
    params: { percentOff: '100.00', ...params } as BuyXGetYParams,
    ...o
  }
}

const ctx = (o: Partial<EngineContext> = {}): EngineContext => ({
  now,
  isFirstPurchase: false,
  customerId: null,
  couponCode: null,
  eligibleCustomerIds: new Map(),
  ...o
})
const run = (lines: EngineLine[], rules: EngineRule[], c = ctx()) =>
  evaluateCart(lines, rules, c)
const sum = (a: { cents: number }[]) => a.reduce((s, x) => s + x.cents, 0)

describe('evaluateCart - compre X leve Y', () => {
  it('compre 2 leve 1 com 100/80/60: a mais barata sai de graça (6000)', () => {
    const r = run(
      [
        line({ index: 0, unitCents: 10000 }),
        line({ index: 1, unitCents: 8000 }),
        line({ index: 2, unitCents: 6000 })
      ],
      [rule({ buy: 2, get: 1 })]
    )
    expect(r.totalDiscountCents).toBe(6000)
    expect(r.applied[0].perLine).toEqual([{ index: 2, cents: 6000 }])
    expect(r.hints).toEqual([])
  })

  it('o grupo é formado do mais caro ao mais barato, independente da ordem do carrinho', () => {
    const r = run(
      [
        line({ index: 0, unitCents: 6000 }),
        line({ index: 1, unitCents: 10000 }),
        line({ index: 2, unitCents: 8000 })
      ],
      [rule({ buy: 2, get: 1 })]
    )
    expect(r.applied[0].perLine).toEqual([{ index: 0, cents: 6000 }])
  })

  it('5 unidades dão um só grupo; a sobra não conta e gera dica', () => {
    const r = run(
      [line({ index: 0, quantity: 5, unitCents: 3000 })],
      [rule({ buy: 2, get: 1 })]
    )
    expect(r.totalDiscountCents).toBe(3000)
    expect(r.hints).toEqual([
      { ruleId: r.applied[0].ruleId, kind: 'MISSING_ITEMS', missingItems: 1 }
    ])
  })

  it('6 unidades dão dois grupos', () => {
    const r = run(
      [line({ index: 0, quantity: 6, unitCents: 3000 })],
      [rule({ buy: 2, get: 1 })]
    )
    expect(r.totalDiscountCents).toBe(6000)
    expect(r.hints).toEqual([])
  })

  it('com 2 de 3 unidades exigidas: sem desconto e dica de 1 peça', () => {
    const rl = rule({ buy: 2, get: 1 })
    const r = run([line({ index: 0, quantity: 2 })], [rl])
    expect(r.applied).toEqual([])
    expect(r.hints).toEqual([
      { ruleId: rl.id, kind: 'MISSING_ITEMS', missingItems: 1 }
    ])
  })

  it('mesmo modelo em duas linhas (promoção + normal) entra como unidades separadas', () => {
    const r = run(
      [
        line({ index: 0, unitCents: 8000, promoted: true }),
        line({ index: 1, unitCents: 10000, quantity: 2 })
      ],
      [rule({ buy: 2, get: 1 })]
    )
    // 100,100,80 -> a de 80 (linha 0, promovida) é a grátis
    expect(r.totalDiscountCents).toBe(8000)
    expect(r.applied[0].perLine).toEqual([{ index: 0, cents: 8000 }])
  })

  it('percentOff 50: metade do preço da mais barata', () => {
    const r = run(
      [line({ index: 0, quantity: 3, unitCents: 9999 })],
      [rule({ buy: 2, get: 1, percentOff: '50.00' })]
    )
    expect(r.totalDiscountCents).toBe(4999) // floor(9999 * 50%)
  })

  it('compre 1 leve 1 em quantidade par: metade das unidades, as mais baratas', () => {
    const r = run(
      [
        line({ index: 0, unitCents: 5000 }),
        line({ index: 1, unitCents: 4000 }),
        line({ index: 2, unitCents: 3000 }),
        line({ index: 3, unitCents: 2000 })
      ],
      [rule({ buy: 1, get: 1 })]
    )
    // grupos (50,40) (30,20): 40 e 20 grátis
    expect(r.totalDiscountCents).toBe(6000)
    expect(r.applied[0].perLine).toEqual([
      { index: 1, cents: 4000 },
      { index: 3, cents: 2000 }
    ])
  })

  it('compre 1 leve 2: duas mais baratas do grupo', () => {
    const r = run(
      [
        line({ index: 0, unitCents: 9000 }),
        line({ index: 1, unitCents: 7000 }),
        line({ index: 2, unitCents: 5000 })
      ],
      [rule({ buy: 1, get: 2 })]
    )
    expect(r.totalDiscountCents).toBe(12000)
  })

  it('empate de preço: unidade de menor índice fica no início, a de maior índice é a grátis', () => {
    const r = run(
      [line({ index: 0 }), line({ index: 1 })],
      [rule({ buy: 1, get: 1 })]
    )
    expect(r.applied[0].perLine).toEqual([{ index: 1, cents: 10000 }])
  })

  it('o desconto de uma linha é a soma das unidades grátis dela e fecha exato', () => {
    const r = run(
      [
        line({ index: 0, quantity: 4, unitCents: 3333 }),
        line({ index: 1, quantity: 2, unitCents: 1001 })
      ],
      [rule({ buy: 2, get: 1 })]
    )
    // 3333 x4, 1001 x2 -> 6 unidades, 2 grupos: [3333,3333,3333] [3333,1001,1001]
    expect(r.applied[0].discountCents).toBe(3333 + 1001)
    expect(sum(r.applied[0].perLine)).toBe(r.applied[0].discountCents)
  })

  it('escopo: só unidades do modelo/categoria da regra entram', () => {
    const r = run(
      [
        line({ index: 0, productModelId: MA, unitCents: 5000, quantity: 2 }),
        line({ index: 1, productModelId: MB, unitCents: 1000, quantity: 5 })
      ],
      [
        rule(
          { buy: 1, get: 1 },
          { scope: { models: [MA], categories: [], all: false } }
        )
      ]
    )
    expect(r.totalDiscountCents).toBe(5000)
    expect(r.applied[0].perLine).toEqual([{ index: 0, cents: 5000 }])
  })

  it('excludePromoted tira as unidades promovidas do grupo', () => {
    const lines = [
      line({ index: 0, unitCents: 5000, promoted: true }),
      line({ index: 1, unitCents: 9000 }),
      line({ index: 2, unitCents: 7000 })
    ]
    const withPromo = run(lines, [rule({ buy: 2, get: 1 })])
    expect(withPromo.totalDiscountCents).toBe(5000)
    const without = run(lines, [
      rule({ buy: 2, get: 1 }, { excludePromoted: true })
    ])
    expect(without.applied).toEqual([])
    expect(without.hints[0]).toMatchObject({
      kind: 'MISSING_ITEMS',
      missingItems: 1
    })
  })

  it('janela e cliente exclusivo são respeitados', () => {
    const l = [line({ index: 0, quantity: 3 })]
    const late = rule({ buy: 2, get: 1 }, { endsAt: now })
    expect(run(l, [late]).applied).toEqual([])
    const excl = rule({ buy: 2, get: 1 })
    const c = ctx({
      customerId: id('c1'),
      eligibleCustomerIds: new Map([[excl.id, [id('c2')]]])
    })
    expect(run(l, [excl], c).applied).toEqual([])
    const ok = ctx({
      customerId: id('c2'),
      eligibleCustomerIds: new Map([[excl.id, [id('c2')]]])
    })
    expect(run(l, [excl], ok).totalDiscountCents).toBe(10000)
  })

  it('não somável compete com somável: vale só se supera o desconto somável', () => {
    const l = [line({ index: 0, quantity: 3 })]
    const bx = rule({ buy: 2, get: 1 }, { stackable: false }) // 10000
    const od = (value: string): EngineRule => ({
      ...rule({ buy: 1, get: 1 }),
      id: id(`od-${value}`),
      kind: CartRuleKind.ORDER_DISCOUNT,
      params: { discountKind: 'AMOUNT', value }
    })
    const big = od('150.00') // 15000 > 10000: a somável vence
    const r = run(l, [bx, big])
    expect(r.applied.map((a) => a.ruleId)).toEqual([big.id])
    const small = od('50.00') // 5000 < 10000: a não somável vence
    expect(run(l, [bx, small]).applied).toEqual([
      expect.objectContaining({ ruleId: bx.id, discountCents: 10000 })
    ])
  })

  it('sem unidades elegíveis: sem desconto e sem dica', () => {
    const r = run(
      [line({ index: 0, quantity: 3 })],
      [
        rule(
          { buy: 2, get: 1 },
          { scope: { models: [MB], categories: [], all: false } }
        )
      ]
    )
    expect(r.applied).toEqual([])
    expect(r.hints).toEqual([])
  })

  it('ordena pelo valor restante: regra somável anterior muda qual unidade é a mais barata', () => {
    const od: EngineRule = {
      ...rule({ buy: 1, get: 1 }),
      id: id('od-prev'),
      kind: CartRuleKind.ORDER_DISCOUNT,
      priority: 1,
      scope: { models: [MA], categories: [], all: false },
      params: { discountKind: 'AMOUNT', value: '50.00' }
    }
    const r = run(
      [
        line({ index: 0, productModelId: MA, unitCents: 6000 }),
        line({ index: 1, productModelId: MB, unitCents: 5000 })
      ],
      [od, rule({ buy: 1, get: 1 })]
    )
    // restante: linha 0 = 1000, linha 1 = 5000 -> a grátis é a da linha 0 (1000)
    expect(r.applied[1].perLine).toEqual([{ index: 0, cents: 1000 }])
    expect(r.applied[1].discountCents).toBe(1000)
  })

  it('somável depois de desconto de pedido: limitado ao valor restante da linha', () => {
    const od: EngineRule = {
      ...rule({ buy: 1, get: 1 }),
      id: id('od'),
      kind: CartRuleKind.ORDER_DISCOUNT,
      priority: 1,
      params: { discountKind: 'PERCENT', value: '50.00' }
    }
    const bx = rule({ buy: 1, get: 1 })
    const r = run([line({ index: 0, quantity: 2 })], [od, bx])
    // pedido: 10000 (50% de 20000); restante 10000 -> unidade grátis vale 5000 restantes
    expect(r.applied.map((a) => a.discountCents)).toEqual([10000, 5000])
    expect(r.totalDiscountCents).toBe(15000)
  })

  it('percentOff 0 ou ausente: 0 não aplica; ausente vale 100; acima de 100 não aplica e é relatado', () => {
    const l = [line({ index: 0, quantity: 2 })]
    expect(
      run(l, [rule({ buy: 1, get: 1, percentOff: '0.00' })]).applied
    ).toEqual([])
    const missing = rule({ buy: 1, get: 1 })
    ;(missing.params as Partial<BuyXGetYParams>).percentOff = undefined
    expect(run(l, [missing]).totalDiscountCents).toBe(10000)
    const errors: unknown[] = []
    const bad = run(
      l,
      [rule({ buy: 1, get: 1, percentOff: '100.01' })],
      ctx({ onRuleError: (_, e) => errors.push(e) })
    )
    expect(bad.applied).toEqual([])
    expect(errors).toHaveLength(1)
    expect(errors[0]).toBeInstanceOf(RangeError)
  })

  it('buy/get inválidos e params vazio: sem desconto, relatado, regra boa segue', () => {
    const l = [line({ index: 0, quantity: 2 })]
    const good = rule({ buy: 1, get: 1 })
    for (const bad of [
      rule({ buy: 0, get: 1 }),
      rule({ buy: 1, get: 0 }),
      rule({ buy: 1.5, get: 1 }),
      { ...rule({ buy: 1, get: 1 }), params: {} as BuyXGetYParams }
    ]) {
      const errors: UUID[] = []
      const r = run(
        l,
        [bad, good],
        ctx({ onRuleError: (rid) => errors.push(rid) })
      )
      expect(r.applied.map((a) => a.ruleId)).toEqual([good.id])
      expect(errors).toEqual([bad.id])
      expect(run(l, [bad]).applied).toEqual([])
    }
  })
})
