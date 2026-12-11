import type { UUID } from 'crypto'
import {
  CartRuleKind,
  type EngineContext,
  type EngineLine,
  type EngineRule,
  type OrderDiscountParams
} from '@/modules/cart-rule/domain/cart-rule.types'
import { evaluateCart } from '@/modules/cart-rule/domain/services/cart-rule-engine'

const id = (s: string) => s as UUID
const MA = id('model-a')
const MB = id('model-b')
const CA = id('cat-a')
const CB = id('cat-b')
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
  params: OrderDiscountParams,
  o: Partial<EngineRule> = {}
): EngineRule {
  seq += 1
  return {
    id: id(`rule-${seq}`),
    kind: CartRuleKind.ORDER_DISCOUNT,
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
const pct = (value: string, extra: Partial<OrderDiscountParams> = {}) =>
  ({ discountKind: 'PERCENT', value, ...extra }) as OrderDiscountParams
const amt = (value: string, extra: Partial<OrderDiscountParams> = {}) =>
  ({ discountKind: 'AMOUNT', value, ...extra }) as OrderDiscountParams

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

describe('evaluateCart - desconto de pedido', () => {
  it('10% com teto de R$ 30 sobre R$ 400 -> 3000 centavos', () => {
    const r = run(
      [line({ index: 0, quantity: 4 })],
      [rule(pct('10.00', { maxDiscount: '30.00' }))]
    )
    expect(r.totalDiscountCents).toBe(3000)
    expect(r.applied[0].discountCents).toBe(3000)
    expect(r.applied[0].perLine).toEqual([{ index: 0, cents: 3000 }])
  })

  it('sem teto o mesmo 10% dá 4000', () => {
    const r = run([line({ index: 0, quantity: 4 })], [rule(pct('10.00'))])
    expect(r.totalDiscountCents).toBe(4000)
  })

  it('R$ 30 com mínimo R$ 300 e carrinho de R$ 299,99 -> sem desconto e hint', () => {
    const rl = rule(amt('30.00'), { minOrderTotal: '300.00' })
    const r = run([line({ index: 0, unitCents: 29999 })], [rl])
    expect(r.totalDiscountCents).toBe(0)
    expect(r.applied).toEqual([])
    expect(r.hints).toEqual([
      { ruleId: rl.id, kind: 'MISSING_TOTAL', missingCents: 1 }
    ])
  })

  it('no mínimo exato o desconto vale', () => {
    const r = run(
      [line({ index: 0, unitCents: 30000 })],
      [rule(amt('30.00'), { minOrderTotal: '300.00' })]
    )
    expect(r.totalDiscountCents).toBe(3000)
    expect(r.hints).toEqual([])
  })

  it('mínimo de peças: hint MISSING_ITEMS', () => {
    const rl = rule(pct('10.00'), { minItems: 3 })
    const r = run([line({ index: 0, quantity: 2 })], [rl])
    expect(r.applied).toEqual([])
    expect(r.hints).toEqual([
      { ruleId: rl.id, kind: 'MISSING_ITEMS', missingItems: 1 }
    ])
    expect(run([line({ index: 0, quantity: 3 })], [rl]).applied).toHaveLength(1)
  })

  describe('faixas', () => {
    const tiers = pct('0.00', {
      tiers: [
        { by: 'ITEMS', min: '3', value: '10.00' },
        { by: 'ITEMS', min: '5', value: '15.00' }
      ]
    })
    it('5 peças -> 15%', () => {
      const r = run([line({ index: 0, quantity: 5 })], [rule(tiers)])
      expect(r.totalDiscountCents).toBe(7500)
    })
    it('3 peças -> 10% e hint da próxima faixa', () => {
      const rl = rule(tiers)
      const r = run([line({ index: 0, quantity: 3 })], [rl])
      expect(r.totalDiscountCents).toBe(3000)
      expect(r.hints).toEqual([
        { ruleId: rl.id, kind: 'MISSING_ITEMS', missingItems: 2 }
      ])
    })
    it('2 peças -> nenhuma faixa, hint para a primeira', () => {
      const rl = rule(tiers)
      const r = run([line({ index: 0, quantity: 2 })], [rl])
      expect(r.applied).toEqual([])
      expect(r.hints).toEqual([
        { ruleId: rl.id, kind: 'MISSING_ITEMS', missingItems: 1 }
      ])
    })
    it('faixas por total: acima de R$ 200 5%, R$ 400 10%', () => {
      const t = amt('0.00', {
        discountKind: 'PERCENT',
        tiers: [
          { by: 'TOTAL', min: '200.00', value: '5.00' },
          { by: 'TOTAL', min: '400.00', value: '10.00' }
        ]
      })
      expect(
        run([line({ index: 0, unitCents: 25000 })], [rule(t)])
          .totalDiscountCents
      ).toBe(1250)
      const r = run([line({ index: 0, unitCents: 40000 })], [rule(t)])
      expect(r.totalDiscountCents).toBe(4000)
      expect(r.hints).toEqual([])
      const low = run([line({ index: 0, unitCents: 39950 })], [rule(t)])
      expect(low.hints[0]).toMatchObject({
        kind: 'MISSING_TOTAL',
        missingCents: 50
      })
    })
  })

  it('percentual arredondado para baixo: 33,33% de R$ 100,01', () => {
    const r = run([line({ index: 0, unitCents: 10001 })], [rule(pct('33.33'))])
    expect(r.totalDiscountCents).toBe(3333)
    // 50% de 0,01 -> 0
    expect(
      run([line({ index: 0, unitCents: 1 })], [rule(pct('50.00'))])
        .totalDiscountCents
    ).toBe(0)
  })

  it('linha nunca abaixo de zero: R$ 50 em carrinho de R$ 30 -> 3000', () => {
    const r = run([line({ index: 0, unitCents: 3000 })], [rule(amt('50.00'))])
    expect(r.totalDiscountCents).toBe(3000)
    expect(r.applied[0].perLine).toEqual([{ index: 0, cents: 3000 }])
  })

  it('percentual acima de 100% é limitado ao valor', () => {
    const r = run([line({ index: 0, unitCents: 3000 })], [rule(pct('150.00'))])
    expect(r.totalDiscountCents).toBe(3000)
  })

  it('rateia o desconto entre linhas com soma exata', () => {
    const r = run(
      [
        line({ index: 0, unitCents: 10000 }),
        line({ index: 1, unitCents: 5000 }),
        line({ index: 2, unitCents: 5000 })
      ],
      [rule(amt('10.01'))]
    )
    expect(r.applied[0].perLine).toEqual([
      { index: 0, cents: 501 },
      { index: 1, cents: 250 },
      { index: 2, cents: 250 }
    ])
    expect(r.totalDiscountCents).toBe(1001)
  })

  it('excludePromoted tira a linha promocional do escopo', () => {
    const lines = [
      line({ index: 0, unitCents: 10000, promoted: true }),
      line({ index: 1, unitCents: 10000 })
    ]
    const r = run(lines, [rule(pct('10.00'), { excludePromoted: true })])
    expect(r.totalDiscountCents).toBe(1000)
    expect(r.applied[0].perLine).toEqual([{ index: 1, cents: 1000 }])
    // sem excludePromoted entra tudo
    expect(run(lines, [rule(pct('10.00'))]).totalDiscountCents).toBe(2000)
  })

  it('mínimo conta só linhas do escopo (promovida excluída)', () => {
    const rl = rule(amt('10.00'), {
      excludePromoted: true,
      minOrderTotal: '150.00'
    })
    const r = run(
      [
        line({ index: 0, unitCents: 10000, promoted: true }),
        line({ index: 1, unitCents: 10000 })
      ],
      [rl]
    )
    expect(r.applied).toEqual([])
    expect(r.hints[0]).toMatchObject({
      kind: 'MISSING_TOTAL',
      missingCents: 5000
    })
  })

  it('escopo por categoria e por modelo', () => {
    const lines = [
      line({ index: 0, categoryId: CA, unitCents: 10000 }),
      line({ index: 1, categoryId: CB, productModelId: MB, unitCents: 20000 })
    ]
    const cat = run(lines, [
      rule(pct('10.00'), {
        scope: { models: [], categories: [CB], all: false }
      })
    ])
    expect(cat.applied[0].perLine).toEqual([{ index: 1, cents: 2000 }])
    const mod = run(lines, [
      rule(pct('10.00'), {
        scope: { models: [MA], categories: [], all: false }
      })
    ])
    expect(mod.applied[0].perLine).toEqual([{ index: 0, cents: 1000 }])
    const none = run(lines, [
      rule(pct('10.00'), {
        scope: { models: [id('x')], categories: [], all: false }
      })
    ])
    expect(none.applied).toEqual([])
  })

  it('janela de datas e encerramento manual', () => {
    const l = [line({ index: 0 })]
    const early = rule(pct('10.00'), {
      startsAt: new Date('2026-06-16T00:00:00Z')
    })
    const late = rule(pct('10.00'), {
      endsAt: new Date('2026-06-15T12:00:00Z')
    })
    const ended = rule(pct('10.00'), {
      endedAt: new Date('2026-06-10T00:00:00Z')
    })
    expect(run(l, [early, late, ended]).applied).toEqual([])
    const startsNow = rule(pct('10.00'), { startsAt: now })
    expect(run(l, [startsNow]).applied).toHaveLength(1)
  })

  it('fronteira da janela: endsAt == now encerrou; endsAt = now + 1ms vale', () => {
    const l = [line({ index: 0 })]
    const atNow = rule(pct('10.00'), { endsAt: now })
    expect(run(l, [atNow]).applied).toEqual([])
    const justAfter = rule(pct('10.00'), {
      endsAt: new Date(now.getTime() + 1)
    })
    expect(run(l, [justAfter]).applied).toHaveLength(1)
  })

  it('regra esgotada não aplica (automática: sem hint)', () => {
    const r = run(
      [line({ index: 0 })],
      [rule(pct('10.00'), { exhausted: true })]
    )
    expect(r.applied).toEqual([])
    expect(r.hints).toEqual([])
  })

  describe('primeira compra', () => {
    const rl = () => rule(pct('10.00'), { firstPurchaseOnly: true })
    it('recusada para cliente com compra anterior', () => {
      const r = run(
        [line({ index: 0 })],
        [rl()],
        ctx({ isFirstPurchase: false })
      )
      expect(r.applied).toEqual([])
    })
    it('vale para primeira compra', () => {
      const r = run(
        [line({ index: 0 })],
        [rl()],
        ctx({ isFirstPurchase: true })
      )
      expect(r.totalDiscountCents).toBe(1000)
    })
  })

  describe('exclusiva de clientes', () => {
    it('só clientes listadas', () => {
      const rl = rule(pct('10.00'))
      const elig = new Map([[rl.id, [id('c1')]]])
      const l = [line({ index: 0 })]
      expect(
        run(l, [rl], ctx({ customerId: id('c1'), eligibleCustomerIds: elig }))
          .applied
      ).toHaveLength(1)
      expect(
        run(l, [rl], ctx({ customerId: id('c2'), eligibleCustomerIds: elig }))
          .applied
      ).toEqual([])
      expect(
        run(l, [rl], ctx({ customerId: null, eligibleCustomerIds: elig }))
          .applied
      ).toEqual([])
    })
  })

  describe('cupom', () => {
    const l = [line({ index: 0 })]
    it('casa o código sem diferenciar maiúsculas e espaços nas pontas', () => {
      const rl = rule(pct('10.00'), { code: 'BEMVINDA10' })
      const r = run(l, [rl], ctx({ couponCode: '  bemvinda10 ' }))
      expect(r.totalDiscountCents).toBe(1000)
    })
    it('regra com código nunca aplica sem o cupom', () => {
      const rl = rule(pct('10.00'), { code: 'X1' })
      expect(run(l, [rl]).applied).toEqual([])
      expect(run(l, [rl]).hints).toEqual([])
      expect(run(l, [rl], ctx({ couponCode: 'OUTRO' })).applied).toEqual([])
    })
    it('cupom desconhecido: COUPON_UNKNOWN', () => {
      const r = run(l, [], ctx({ couponCode: 'nada' }))
      expect(r.hints).toEqual([
        { ruleId: null, code: 'NADA', kind: 'COUPON_UNKNOWN' }
      ])
    })
    const bad: [string, Partial<EngineRule>, Partial<EngineContext>, string][] =
      [
        [
          'não começou',
          { startsAt: new Date('2026-06-16T00:00:00Z') },
          {},
          'COUPON_NOT_STARTED'
        ],
        [
          'vencido',
          { endsAt: new Date('2026-06-10T00:00:00Z') },
          {},
          'COUPON_ENDED'
        ],
        [
          'encerrado à mão',
          { endedAt: new Date('2026-06-14T00:00:00Z') },
          {},
          'COUPON_ENDED'
        ],
        ['esgotado', { exhausted: true }, {}, 'COUPON_EXHAUSTED'],
        [
          'primeira compra',
          { firstPurchaseOnly: true },
          { isFirstPurchase: false },
          'COUPON_NOT_FIRST_PURCHASE'
        ]
      ]
    it.each(bad)('%s', (_n, over, c, kind) => {
      const rl = rule(pct('10.00'), { code: 'CUPOM', ...over })
      const r = run(l, [rl], ctx({ couponCode: 'cupom', ...c }))
      expect(r.applied).toEqual([])
      expect(r.hints).toEqual([{ ruleId: rl.id, code: 'CUPOM', kind }])
    })
    describe('exclusivo: quem não está na lista vê COUPON_UNKNOWN (sem enumeração)', () => {
      const vip = () => rule(pct('10.00'), { code: 'VIP' })
      const listed = (r: EngineRule) =>
        new Map([[r.id, [id('c1')]]]) as Map<UUID, UUID[]>
      it.each([
        ['outra cliente', id('c2')],
        ['anônima', null]
      ])('%s', (_n, customerId) => {
        const rl = vip()
        const r = run(
          l,
          [rl],
          ctx({
            couponCode: 'vip',
            customerId,
            eligibleCustomerIds: listed(rl)
          })
        )
        expect(r.applied).toEqual([])
        expect(r.hints).toEqual([
          { ruleId: null, code: 'VIP', kind: 'COUPON_UNKNOWN' }
        ])
      })
      it('agendado, vencido ou esgotado, exclusivo: igual a desconhecido', () => {
        for (const over of [
          { startsAt: new Date('2026-06-16T00:00:00Z') },
          { endsAt: new Date('2026-06-10T00:00:00Z') },
          { exhausted: true }
        ]) {
          const rl = rule(pct('10.00'), { code: 'VIP', ...over })
          const r = run(
            l,
            [rl],
            ctx({
              couponCode: 'vip',
              customerId: id('c2'),
              eligibleCustomerIds: listed(rl)
            })
          )
          expect(r.hints).toEqual([
            { ruleId: null, code: 'VIP', kind: 'COUPON_UNKNOWN' }
          ])
        }
      })
      it('a cliente da lista usa o cupom', () => {
        const rl = vip()
        const r = run(
          l,
          [rl],
          ctx({
            couponCode: 'vip',
            customerId: id('c1'),
            eligibleCustomerIds: listed(rl)
          })
        )
        expect(r.totalDiscountCents).toBe(1000)
        expect(r.hints).toEqual([])
      })
      it('agendado e não exclusivo mantém COUPON_NOT_STARTED', () => {
        const rl = rule(pct('10.00'), {
          code: 'LOGO',
          startsAt: new Date('2026-06-16T00:00:00Z')
        })
        expect(run(l, [rl], ctx({ couponCode: 'logo' })).hints).toEqual([
          { ruleId: rl.id, code: 'LOGO', kind: 'COUPON_NOT_STARTED' }
        ])
      })
    })
    describe('cupom válido sem desconto: COUPON_NOT_ELIGIBLE', () => {
      const notEligible = (code: string) => ({
        ruleId: expect.any(String),
        code,
        kind: 'COUPON_NOT_ELIGIBLE'
      })
      it('fora do escopo do carrinho', () => {
        const rl = rule(pct('10.00'), {
          code: 'ANEIS',
          scope: { models: [], categories: [CB], all: false }
        })
        const r = run(l, [rl], ctx({ couponCode: 'aneis' }))
        expect(r.applied).toEqual([])
        expect(r.hints).toEqual([notEligible('ANEIS')])
      })
      it('só linhas promovidas e a regra exclui promovidas', () => {
        const rl = rule(pct('10.00'), {
          code: 'SEMPROMO',
          excludePromoted: true
        })
        const r = run(
          [line({ index: 0, promoted: true })],
          [rl],
          ctx({ couponCode: 'sempromo' })
        )
        expect(r.hints).toEqual([notEligible('SEMPROMO')])
      })
      it('não somável que perde para as somáveis', () => {
        const auto = rule(pct('20.00'))
        const rl = rule(pct('10.00'), { code: 'FRACO', stackable: false })
        const r = run(l, [auto, rl], ctx({ couponCode: 'fraco' }))
        expect(r.applied.map((a) => a.ruleId)).toEqual([auto.id])
        expect(r.hints).toEqual([notEligible('FRACO')])
      })
      it('condição não atendida: só a dica de falta, sem NOT_ELIGIBLE', () => {
        const rl = rule(amt('5.00'), { code: 'MIN', minOrderTotal: '200.00' })
        const r = run(l, [rl], ctx({ couponCode: 'min' }))
        expect(r.hints.map((h) => h.kind)).toEqual(['MISSING_TOTAL'])
      })
      it('cupom aplicado não gera a dica', () => {
        const rl = rule(pct('10.00'), { code: 'OK1' })
        const r = run(l, [rl], ctx({ couponCode: 'ok1' }))
        expect(r.hints).toEqual([])
      })
    })
    it('cupom com mínimo não atendido traz o código na dica', () => {
      const rl = rule(amt('5.00'), { code: 'MIN', minOrderTotal: '200.00' })
      const r = run(l, [rl], ctx({ couponCode: 'min' }))
      expect(r.hints[0]).toEqual({
        ruleId: rl.id,
        code: 'MIN',
        kind: 'MISSING_TOTAL',
        missingCents: 10000
      })
    })
    it('só o cupom informado entra; os outros códigos ficam de fora', () => {
      const a = rule(pct('10.00'), { code: 'A' })
      const b = rule(pct('20.00'), { code: 'B' })
      expect(run(l, [a, b], ctx({ couponCode: 'a' })).totalDiscountCents).toBe(
        1000
      )
    })
  })

  describe('combinação', () => {
    it('dois descontos somam sobre o valor restante', () => {
      const r = run(
        [line({ index: 0, unitCents: 10000 })],
        [
          rule(pct('10.00'), { priority: 1 }),
          rule(pct('10.00'), { priority: 2 })
        ]
      )
      // 10000 -> -1000 = 9000 -> -900 = 8100
      expect(r.applied.map((a) => a.discountCents)).toEqual([1000, 900])
      expect(r.totalDiscountCents).toBe(1900)
    })

    it('ordem por prioridade muda o resultado (valor, depois percentual)', () => {
      const lines = [line({ index: 0, unitCents: 10000 })]
      const fixed = rule(amt('10.00'), { priority: 1 })
      const percent = rule(pct('10.00'), { priority: 2 })
      // 10000 -1000 = 9000 -900
      expect(run(lines, [percent, fixed]).totalDiscountCents).toBe(1900)
      const f2 = rule(amt('10.00'), { priority: 3 })
      // 10000 -1000(percent) = 9000 -1000 = 8000
      expect(run(lines, [f2, percent]).totalDiscountCents).toBe(2000)
    })

    it('empate de prioridade: a mais antiga primeiro', () => {
      const lines = [line({ index: 0, unitCents: 10000 })]
      const old = rule(amt('10.00'), {
        createdAt: new Date('2026-01-01T00:00:00Z')
      })
      const recent = rule(pct('10.00'), {
        createdAt: new Date('2026-03-01T00:00:00Z')
      })
      const r = run(lines, [recent, old])
      expect(r.applied.map((a) => a.ruleId)).toEqual([old.id, recent.id])
      expect(r.totalDiscountCents).toBe(1000 + 900)
    })

    it('descontos somados nunca passam do total do carrinho', () => {
      const lines = [line({ index: 0, unitCents: 5000 })]
      const r = run(lines, [
        rule(amt('30.00'), { priority: 1 }),
        rule(amt('30.00'), { priority: 2 }),
        rule(pct('50.00'), { priority: 3 })
      ])
      expect(r.totalDiscountCents).toBe(5000)
      const perLine = r.applied.reduce(
        (s, a) => s + a.perLine.reduce((x, p) => x + p.cents, 0),
        0
      )
      expect(perLine).toBe(5000)
      expect(r.applied.map((a) => a.discountCents)).toEqual([3000, 2000])
    })

    it('regra não somável só vale se for a maior', () => {
      const lines = [line({ index: 0, unitCents: 10000 })]
      const big = rule(pct('30.00'), { stackable: false })
      const small = rule(pct('10.00'))
      const small2 = rule(pct('10.00'))
      // somáveis = 1000 + 900 = 1900 < 3000: só a não somável
      const win = run(lines, [small, small2, big])
      expect(win.applied.map((a) => a.ruleId)).toEqual([big.id])
      expect(win.totalDiscountCents).toBe(3000)
      // somáveis valem mais que a não somável: ela cai
      const weak = rule(pct('15.00'), { stackable: false })
      const lose = run(lines, [small, small2, weak])
      expect(lose.applied.map((a) => a.ruleId)).toEqual([small.id, small2.id])
      expect(lose.totalDiscountCents).toBe(1900)
    })

    it('empate com as somáveis: as somáveis ficam', () => {
      const lines = [line({ index: 0, unitCents: 10000 })]
      const tie = rule(pct('10.00'), { stackable: false })
      const s = rule(pct('10.00'))
      const r = run(lines, [tie, s])
      expect(r.applied.map((a) => a.ruleId)).toEqual([s.id])
    })

    it('entre duas não somáveis vale só a maior', () => {
      const lines = [line({ index: 0, unitCents: 10000 })]
      const a = rule(pct('10.00'), { stackable: false })
      const b = rule(pct('20.00'), { stackable: false })
      const r = run(lines, [a, b])
      expect(r.applied.map((x) => x.ruleId)).toEqual([b.id])
    })

    it('sozinha, a não somável vale', () => {
      const r = run(
        [line({ index: 0 })],
        [rule(pct('10.00'), { stackable: false })]
      )
      expect(r.totalDiscountCents).toBe(1000)
    })
  })

  it('BUY_X_GET_Y e BUNDLE sem unidades suficientes não atrapalham a regra de pedido', () => {
    const bx = rule({ buy: 2, get: 1, percentOff: '100.00' } as never, {
      kind: CartRuleKind.BUY_X_GET_Y
    })
    const bd = rule(
      {
        items: [{ productModelId: id('x'), quantity: 1 }],
        bundlePrice: '1.00'
      } as never,
      { kind: CartRuleKind.BUNDLE }
    )
    const r = run([line({ index: 0 })], [bx, bd, rule(pct('10.00'))])
    expect(r.applied).toHaveLength(1)
    expect(r.totalDiscountCents).toBe(1000)
  })

  it('carrinho vazio ou sem regras', () => {
    expect(run([], [rule(pct('10.00'))])).toEqual({
      applied: [],
      totalDiscountCents: 0,
      hints: []
    })
    expect(run([line({ index: 0 })], []).totalDiscountCents).toBe(0)
  })

  it('invariante: perLine soma o desconto da regra e total = soma das regras', () => {
    const lines = [
      line({ index: 0, unitCents: 3333, quantity: 3 }),
      line({ index: 1, unitCents: 1999, quantity: 2, promoted: true }),
      line({ index: 2, unitCents: 7 })
    ]
    const r = run(lines, [
      rule(pct('12.34'), { priority: 1 }),
      rule(amt('7.77'), { priority: 2 }),
      rule(pct('9.99'), { priority: 3 })
    ])
    const lineSum = new Map<number, number>()
    for (const a of r.applied) {
      expect(a.perLine.reduce((s, p) => s + p.cents, 0)).toBe(a.discountCents)
      for (const p of a.perLine)
        lineSum.set(p.index, (lineSum.get(p.index) ?? 0) + p.cents)
    }
    expect(r.totalDiscountCents).toBe(
      r.applied.reduce((s, a) => s + a.discountCents, 0)
    )
    for (const l of lines)
      expect(lineSum.get(l.index) ?? 0).toBeLessThanOrEqual(
        l.unitCents * l.quantity
      )
  })

  it('params vazio ou valor inválido: sem desconto, relatado, regra boa segue', () => {
    const l = [line({ index: 0 })]
    const good = rule(pct('10.00'))
    for (const params of [{}, pct('abc'), pct('10.00', { maxDiscount: 'x' })]) {
      const bad = rule(params as OrderDiscountParams, { priority: 1 })
      const errors: UUID[] = []
      const r = run(
        l,
        [bad, good],
        ctx({ onRuleError: (rid) => errors.push(rid) })
      )
      expect(r.applied.map((a) => a.ruleId)).toEqual([good.id])
      expect(r.totalDiscountCents).toBe(1000)
      expect(errors).toEqual([bad.id])
    }
  })
})
