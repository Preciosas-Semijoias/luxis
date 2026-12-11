import type { UUID } from 'crypto'
import {
  type BundleParams,
  CartRuleKind,
  type EngineContext,
  type EngineLine,
  type EngineRule
} from '@/modules/cart-rule/domain/cart-rule.types'
import { evaluateCart } from '@/modules/cart-rule/domain/services/cart-rule-engine'

const id = (s: string) => s as UUID
const COLAR = id('model-colar')
const BRINCO = id('model-brinco')
const CA = id('cat-a')
const now = new Date('2026-06-15T12:00:00Z')

const line = (o: Partial<EngineLine> & { index: number }): EngineLine => ({
  productModelId: COLAR,
  categoryId: CA,
  quantity: 1,
  unitCents: 10000,
  promoted: false,
  ...o
})

let seq = 0
function rule(params: BundleParams, o: Partial<EngineRule> = {}): EngineRule {
  seq += 1
  return {
    id: id(`bundle-${seq}`),
    kind: CartRuleKind.BUNDLE,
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
    params,
    ...o
  }
}
const colarBrinco = (price = '120.00'): BundleParams => ({
  items: [
    { productModelId: COLAR, quantity: 1 },
    { productModelId: BRINCO, quantity: 1 }
  ],
  bundlePrice: price
})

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

const colar = (o: Partial<EngineLine> & { index: number }) =>
  line({ productModelId: COLAR, unitCents: 10000, ...o })
const brinco = (o: Partial<EngineLine> & { index: number }) =>
  line({ productModelId: BRINCO, unitCents: 5000, ...o })

describe('evaluateCart - combo', () => {
  it('colar + brinco por R$ 120 com soma R$ 150 -> 3000, rateado nas duas linhas', () => {
    const r = run(
      [colar({ index: 0 }), brinco({ index: 1 })],
      [rule(colarBrinco())]
    )
    expect(r.totalDiscountCents).toBe(3000)
    expect(r.applied[0].perLine).toEqual([
      { index: 0, cents: 2000 },
      { index: 1, cents: 1000 }
    ])
    expect(r.hints).toEqual([])
  })

  it('dois conjuntos completos -> 6000', () => {
    const r = run(
      [colar({ index: 0, quantity: 2 }), brinco({ index: 1, quantity: 2 })],
      [rule(colarBrinco())]
    )
    expect(r.totalDiscountCents).toBe(6000)
    expect(sum(r.applied[0].perLine)).toBe(6000)
  })

  it('sobra de um item não forma conjunto: 2 colares + 1 brinco -> 1 conjunto', () => {
    const r = run(
      [colar({ index: 0, quantity: 2 }), brinco({ index: 1 })],
      [rule(colarBrinco())]
    )
    expect(r.totalDiscountCents).toBe(3000)
  })

  it('conjunto incompleto -> null com dica das peças que faltam', () => {
    const rl = rule(colarBrinco())
    const r = run([colar({ index: 0 })], [rl])
    expect(r.applied).toEqual([])
    expect(r.hints).toEqual([
      { ruleId: rl.id, kind: 'MISSING_ITEMS', missingItems: 1 }
    ])
  })

  it('quantidade exigida maior que 1: faltam peças somadas', () => {
    const rl = rule({
      items: [
        { productModelId: COLAR, quantity: 2 },
        { productModelId: BRINCO, quantity: 3 }
      ],
      bundlePrice: '100.00'
    })
    const r = run([colar({ index: 0 }), brinco({ index: 1 })], [rl])
    expect(r.applied).toEqual([])
    expect(r.hints).toEqual([
      { ruleId: rl.id, kind: 'MISSING_ITEMS', missingItems: 3 }
    ])
  })

  it('combo que custaria mais que a soma -> null, sem dica', () => {
    const r = run(
      [colar({ index: 0 }), brinco({ index: 1 })],
      [rule(colarBrinco('150.00')), rule(colarBrinco('180.00'))]
    )
    expect(r.applied).toEqual([])
    expect(r.hints).toEqual([])
  })

  it('usa as unidades mais baratas do modelo quando há linhas com preços distintos', () => {
    const r = run(
      [
        colar({ index: 0, unitCents: 12000 }),
        colar({ index: 1, unitCents: 9000, promoted: true }),
        brinco({ index: 2 })
      ],
      [rule(colarBrinco())]
    )
    // colar mais barato 9000 + brinco 5000 = 14000 - 12000 = 2000, só na linha 1 e 2
    expect(r.totalDiscountCents).toBe(2000)
    expect(r.applied[0].perLine.map((p) => p.index).sort()).toEqual([1, 2])
    expect(sum(r.applied[0].perLine)).toBe(2000)
  })

  it('várias unidades do mesmo item: conjuntos usam as mais baratas', () => {
    const rl = rule({
      items: [{ productModelId: COLAR, quantity: 2 }],
      bundlePrice: '150.00'
    })
    const r = run(
      [
        colar({ index: 0, unitCents: 10000 }),
        colar({ index: 1, unitCents: 7000 }),
        colar({ index: 2, unitCents: 8000 })
      ],
      [rl]
    )
    // 1 conjunto: 7000 + 8000 = 15000 - 15000 = 0 -> null
    expect(r.applied).toEqual([])
    const r2 = run(
      [
        colar({ index: 0, unitCents: 10000 }),
        colar({ index: 1, unitCents: 7000 }),
        colar({ index: 2, unitCents: 8000 })
      ],
      [rule({ ...rl.params, bundlePrice: '140.00' } as BundleParams)]
    )
    expect(r2.totalDiscountCents).toBe(1000)
    expect(r2.applied[0].perLine.map((p) => p.index).sort()).toEqual([1, 2])
  })

  it('rateio em centavos quebrados fecha exato e não passa do valor da linha', () => {
    const r = run(
      [
        colar({ index: 0, unitCents: 3333 }),
        brinco({ index: 1, unitCents: 3333 }),
        line({ index: 2, productModelId: id('model-c'), unitCents: 3334 })
      ],
      [
        rule({
          items: [
            { productModelId: COLAR, quantity: 1 },
            { productModelId: BRINCO, quantity: 1 },
            { productModelId: id('model-c'), quantity: 1 }
          ],
          bundlePrice: '90.01'
        })
      ]
    )
    expect(r.totalDiscountCents).toBe(999) // 10000 - 9001
    expect(sum(r.applied[0].perLine)).toBe(999)
  })

  it('excludePromoted: linhas promovidas não formam o conjunto', () => {
    const lines = [colar({ index: 0, promoted: true }), brinco({ index: 1 })]
    const rl = rule(colarBrinco(), { excludePromoted: true })
    const r = run(lines, [rl])
    expect(r.applied).toEqual([])
    expect(r.hints).toEqual([
      { ruleId: rl.id, kind: 'MISSING_ITEMS', missingItems: 1 }
    ])
    expect(run(lines, [rule(colarBrinco())]).totalDiscountCents).toBe(3000)
  })

  it('escopo restringe: item fora do escopo não conta', () => {
    const r = run(
      [colar({ index: 0 }), brinco({ index: 1 })],
      [
        rule(colarBrinco(), {
          scope: { models: [COLAR], categories: [], all: false }
        })
      ]
    )
    expect(r.applied).toEqual([])
  })

  it('janela e cliente exclusivo são respeitados', () => {
    const l = [colar({ index: 0 }), brinco({ index: 1 })]
    expect(run(l, [rule(colarBrinco(), { endsAt: now })]).applied).toEqual([])
    const excl = rule(colarBrinco())
    const c = ctx({
      customerId: null,
      eligibleCustomerIds: new Map([[excl.id, [id('c2')]]])
    })
    expect(run(l, [excl], c).applied).toEqual([])
    expect(
      run(l, [rule(colarBrinco(), { endsAt: new Date(now.getTime() + 1) })])
        .totalDiscountCents
    ).toBe(3000)
  })

  it('não somável compete com somável pelo maior desconto', () => {
    const l = [colar({ index: 0 }), brinco({ index: 1 })]
    const combo = rule(colarBrinco(), { stackable: false })
    const od: EngineRule = {
      ...rule(colarBrinco()),
      id: id('od-1'),
      kind: CartRuleKind.ORDER_DISCOUNT,
      params: { discountKind: 'AMOUNT', value: '10.00' }
    }
    expect(run(l, [combo, od]).applied[0].ruleId).toBe(combo.id)
    const bigOd = { ...od, params: { discountKind: 'AMOUNT', value: '50.00' } }
    expect(run(l, [combo, bigOd as EngineRule]).applied[0].ruleId).toBe(od.id)
  })

  it('somável após desconto de pedido: limitado ao valor restante', () => {
    const l = [colar({ index: 0 }), brinco({ index: 1 })]
    const od: EngineRule = {
      ...rule(colarBrinco()),
      id: id('od-2'),
      kind: CartRuleKind.ORDER_DISCOUNT,
      priority: 1,
      params: { discountKind: 'PERCENT', value: '100.00' }
    }
    const r = run(l, [od, rule(colarBrinco())])
    expect(r.applied).toHaveLength(1) // combo não sobra nada para descontar
    expect(r.totalDiscountCents).toBe(15000)
  })

  it('bundlePrice inválido: sem desconto, erro relatado, carrinho segue', () => {
    const l = [colar({ index: 0 }), brinco({ index: 1 })]
    const bad = rule(colarBrinco('abc'))
    const good = rule(colarBrinco())
    const errors: [UUID, unknown][] = []
    const r = run(
      [...l],
      [bad],
      ctx({ onRuleError: (rid, e) => errors.push([rid, e]) })
    )
    expect(r.applied).toEqual([])
    expect(errors).toHaveLength(1)
    expect(errors[0][0]).toBe(bad.id)
    expect(errors[0][1]).toBeInstanceOf(RangeError)

    const errors2: UUID[] = []
    const r2 = run(
      l,
      [bad, good],
      ctx({ onRuleError: (rid) => errors2.push(rid) })
    )
    expect(r2.applied.map((a) => a.ruleId)).toEqual([good.id])
    expect(r2.totalDiscountCents).toBe(3000)
    expect(errors2).toEqual([bad.id]) // uma vez só, apesar das duas passagens
    // sem callback também não quebra
    expect(run(l, [bad, good]).totalDiscountCents).toBe(3000)
  })

  it('params vazio ou sem items (TypeError) não derruba o carrinho', () => {
    const l = [colar({ index: 0 }), brinco({ index: 1 })]
    const empty = rule({} as BundleParams)
    const noItems = rule({ items: [], bundlePrice: '10.00' })
    const errors: unknown[] = []
    const r = run(
      l,
      [empty, noItems, rule(colarBrinco())],
      ctx({ onRuleError: (_, e) => errors.push(e) })
    )
    expect(r.totalDiscountCents).toBe(3000)
    expect(errors).toHaveLength(2)
  })

  it('mesmo modelo repetido em items soma as quantidades (COLAR x1 + COLAR x1 = x2)', () => {
    const dup: BundleParams = {
      items: [
        { productModelId: COLAR, quantity: 1 },
        { productModelId: COLAR, quantity: 1 }
      ],
      bundlePrice: '150.00'
    }
    // dois colares = 1 conjunto (não 2): 20000 - 15000
    const r = run([colar({ index: 0, quantity: 2 })], [rule(dup)])
    expect(r.totalDiscountCents).toBe(5000)
    expect(sum(r.applied[0].perLine)).toBe(5000)
    expect(r.applied[0].perLine).toEqual([{ index: 0, cents: 5000 }])
    // com um colar só falta 1 peça
    const rl = rule(dup)
    const r1 = run([colar({ index: 0 })], [rl])
    expect(r1.applied).toEqual([])
    expect(r1.hints).toEqual([
      { ruleId: rl.id, kind: 'MISSING_ITEMS', missingItems: 1 }
    ])
    // quatro colares = 2 conjuntos
    expect(
      run([colar({ index: 0, quantity: 4 })], [rule(dup)]).totalDiscountCents
    ).toBe(10000)
  })

  it('modelo repetido: soma exata e nenhuma linha passa do próprio valor', () => {
    const r = run(
      [
        colar({ index: 0, unitCents: 3333 }),
        colar({ index: 1, unitCents: 3333 }),
        colar({ index: 2, unitCents: 3334 })
      ],
      [
        rule({
          items: [
            { productModelId: COLAR, quantity: 1 },
            { productModelId: COLAR, quantity: 1 }
          ],
          bundlePrice: '60.01'
        })
      ]
    )
    expect(r.totalDiscountCents).toBe(665) // 6666 - 6001
    expect(sum(r.applied[0].perLine)).toBe(665)
    r.applied[0].perLine.forEach((p) => {
      expect(p.index).not.toBe(2)
      expect(p.cents).toBeLessThanOrEqual(3333)
    })
  })

  it('combo depois de outra regra na mesma linha respeita o valor restante', () => {
    const od: EngineRule = {
      ...rule(colarBrinco()),
      id: id('od-3'),
      kind: CartRuleKind.ORDER_DISCOUNT,
      priority: 1,
      params: { discountKind: 'AMOUNT', value: '140.00' }
    }
    const r = run(
      [colar({ index: 0 }), brinco({ index: 1 })],
      [od, rule(colarBrinco())]
    )
    // pedido 14000 deixa 1000 restantes; o combo (3000) é limitado a 1000
    expect(r.applied.map((a) => a.discountCents)).toEqual([14000, 1000])
    const perIndex = new Map<number, number>()
    for (const a of r.applied)
      for (const p of a.perLine)
        perIndex.set(p.index, (perIndex.get(p.index) ?? 0) + p.cents)
    expect(perIndex.get(0)).toBeLessThanOrEqual(10000)
    expect(perIndex.get(1)).toBeLessThanOrEqual(5000)
    expect(r.totalDiscountCents).toBe(15000)
  })

  it('mesmo modelo em linha promovida e linha normal: consome as mais baratas, rateio fecha', () => {
    const r = run(
      [
        colar({ index: 0, unitCents: 8000, promoted: true }),
        colar({ index: 1, unitCents: 10000, quantity: 2 }),
        brinco({ index: 2, quantity: 2 })
      ],
      [rule(colarBrinco())]
    )
    // 2 conjuntos: colares 8000 + 10000, brincos 10000 = 28000 - 24000
    expect(r.totalDiscountCents).toBe(4000)
    expect(sum(r.applied[0].perLine)).toBe(4000)
    expect(r.applied[0].perLine.map((p) => p.index)).toEqual([0, 1, 2])
  })

  it('quantidade exigida maior que 1 e dois conjuntos completos com preços mistos', () => {
    const r = run(
      [
        colar({ index: 0, quantity: 3 }),
        colar({ index: 1, quantity: 2, unitCents: 9000 }),
        brinco({ index: 2, quantity: 2 })
      ],
      [
        rule({
          items: [
            { productModelId: COLAR, quantity: 2 },
            { productModelId: BRINCO, quantity: 1 }
          ],
          bundlePrice: '150.00'
        })
      ]
    )
    // 2 conjuntos: 4 colares mais baratos (2x9000 + 2x10000) + 2 brincos (10000)
    // = 48000 - 2 x 15000
    expect(r.totalDiscountCents).toBe(18000)
    expect(sum(r.applied[0].perLine)).toBe(18000)
    expect(
      r.applied[0].perLine.find((p) => p.index === 0)?.cents
    ).toBeLessThanOrEqual(20000)
  })
})
