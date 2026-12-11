import type { UUID } from 'crypto'
import { CartRuleKind } from '@/modules/cart-rule/domain/cart-rule.types'
import type {
  ActiveCartRule,
  CartRuleRepository
} from '@/modules/cart-rule/domain/repositories/cart-rule.repository'
import type { CatalogQueryRepository } from '@/modules/catalog/domain/repositories/catalog-query.repository'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'
import {
  type PromotionCandidate,
  PromotionKind
} from '@/modules/promotion/domain/promotion.types'
import type { PromotionRepository } from '@/modules/promotion/domain/repositories/promotion.repository'

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as UUID
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' as UUID
const CAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' as UUID
const CUST = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' as UUID
const NOW = new Date('2026-12-06T12:00:00Z')

const rule = (over: Partial<ActiveCartRule> = {}): ActiveCartRule => ({
  id: 'r1111111-1111-4111-8111-111111111111' as UUID,
  name: 'Regra',
  kind: CartRuleKind.ORDER_DISCOUNT,
  code: null,
  startsAt: new Date('2026-12-01T00:00:00Z'),
  endsAt: new Date('2026-12-31T00:00:00Z'),
  endedAt: null,
  scope: { all: true, models: [], categories: [] },
  excludePromoted: false,
  stackable: true,
  priority: 100,
  createdAt: new Date('2026-11-30T00:00:00Z'),
  firstPurchaseOnly: false,
  minOrderTotal: null,
  minItems: null,
  params: { discountKind: 'PERCENT', value: '10' },
  reserved: 0,
  usesConsumed: 0,
  maxUses: null,
  customerRedemptions: 0,
  perCustomerUses: null,
  exhausted: false,
  eligibleCustomerIds: null,
  ...over
})

function make(
  rules: ActiveCartRule[],
  opts: { promos?: PromotionCandidate[]; confirmedSale?: boolean } = {}
) {
  const catalog = {
    findVisibleByModelIds: async (ids: string[]) =>
      ids
        .filter((id) => id === A || id === B)
        .map((id) => ({
          modelId: id,
          categoryId: CAT,
          suggestedPrice: '100.00'
        })),
    findPricesByModelIds: async () => []
  } as unknown as CatalogQueryRepository
  const findCandidates = jest.fn(async () => opts.promos ?? [])
  const promotions = { findCandidates } as unknown as PromotionRepository
  const findActive = jest.fn(async () => rules)
  const hasConfirmedSale = jest.fn(async () => opts.confirmedSale ?? false)
  const cartRules = {
    findActive,
    hasConfirmedSale
  } as unknown as CartRuleRepository
  return {
    service: new PricingService(catalog, promotions, cartRules),
    findActive,
    hasConfirmedSale,
    findCandidates
  }
}

describe('PricingService.quoteCart', () => {
  it('sem regras a cotação é a de hoje', async () => {
    const { service } = make([])
    const q = await service.quoteCart({
      lines: [{ productModelId: A, quantity: 2 }],
      now: NOW
    })
    const base = await service.quoteForCheckout(
      [{ productModelId: A, quantity: 2 }],
      NOW
    )
    expect(q.lines).toEqual([
      { ...base.lines[0], discountCents: 0, lineTotal: '200.00' }
    ])
    expect(q).toMatchObject({
      subtotal: '200.00',
      total: '200.00',
      applied: [],
      hints: [],
      unavailable: []
    })
  })

  it('regra automática desconta e uma única consulta de regras', async () => {
    const { service, findActive } = make([rule()])
    const q = await service.quoteCart({
      lines: [
        { productModelId: A, quantity: 1 },
        { productModelId: B, quantity: 1 }
      ],
      now: NOW
    })
    expect(findActive).toHaveBeenCalledTimes(1)
    expect(q.total).toBe('180.00')
    expect(q.applied).toEqual([
      { ruleId: rule().id, code: null, name: 'Regra', discount: '20.00' }
    ])
  })

  it('cupom válido aplica e a soma por linha fecha com o desconto total', async () => {
    const { service, findActive } = make([
      rule({
        code: 'BEMVINDA',
        params: { discountKind: 'AMOUNT', value: '10.01' }
      })
    ])
    const q = await service.quoteCart({
      lines: [
        { productModelId: A, quantity: 1 },
        { productModelId: B, quantity: 2 }
      ],
      couponCode: ' bemvinda ',
      now: NOW
    })
    expect(findActive).toHaveBeenCalledWith(NOW, ' bemvinda ', null)
    expect(q.applied[0].discount).toBe('10.01')
    expect(q.lines.reduce((s, l) => s + l.discountCents, 0)).toBe(1001)
    expect(q.total).toBe('289.99')
    expect(q.lines.map((l) => l.lineTotal)).toEqual(
      q.lines.map((l) =>
        (
          (Number(l.unitPrice) * l.quantity * 100 - l.discountCents) /
          100
        ).toFixed(2)
      )
    )
  })

  it('cupom desconhecido, vencido e esgotado viram dicas sem desconto', async () => {
    const lines = [{ productModelId: A, quantity: 1 }]
    const unknown = await make([]).service.quoteCart({
      lines,
      couponCode: 'xx',
      now: NOW
    })
    expect(unknown.hints).toEqual([
      { ruleId: null, code: 'XX', kind: 'COUPON_UNKNOWN' }
    ])
    const ended = await make([
      rule({ code: 'OLD', endsAt: new Date('2026-12-06T12:00:00Z') })
    ]).service.quoteCart({ lines, couponCode: 'old', now: NOW })
    expect(ended.hints[0].kind).toBe('COUPON_ENDED')
    expect(ended.total).toBe('100.00')
    const out = await make([
      rule({ code: 'OUT', exhausted: true })
    ]).service.quoteCart({ lines, couponCode: 'out', now: NOW })
    expect(out.hints[0].kind).toBe('COUPON_EXHAUSTED')
    expect(out.total).toBe('100.00')
  })

  it('cupom exclusivo de outra cliente e anônima: igual a desconhecido', async () => {
    const lines = [{ productModelId: A, quantity: 1 }]
    const r = rule({ code: 'VIP', eligibleCustomerIds: [B as UUID] })
    const other = await make([r]).service.quoteCart({
      lines,
      couponCode: 'vip',
      customerId: CUST,
      now: NOW
    })
    expect(other.hints).toEqual([
      { ruleId: null, code: 'VIP', kind: 'COUPON_UNKNOWN' }
    ])
    const anon = await make([r]).service.quoteCart({
      lines,
      couponCode: 'vip',
      now: NOW
    })
    expect(anon.hints).toEqual([
      { ruleId: null, code: 'VIP', kind: 'COUPON_UNKNOWN' }
    ])
    const mine = await make([
      rule({ code: 'VIP', eligibleCustomerIds: [CUST] })
    ]).service.quoteCart({
      lines,
      couponCode: 'vip',
      customerId: CUST,
      now: NOW
    })
    expect(mine.total).toBe('90.00')
  })

  it('primeira compra: cliente com venda anterior recusa; anônima não tem direito (só logada)', async () => {
    const lines = [{ productModelId: A, quantity: 1 }]
    const r = rule({ code: 'PRIMEIRA', firstPurchaseOnly: true })
    const prev = make([r], { confirmedSale: true })
    const q = await prev.service.quoteCart({
      lines,
      couponCode: 'primeira',
      customerId: CUST,
      now: NOW
    })
    expect(q.hints[0].kind).toBe('COUPON_NOT_FIRST_PURCHASE')
    expect(prev.hasConfirmedSale).toHaveBeenCalledWith(CUST)
    const anon = make([r])
    const a = await anon.service.quoteCart({
      lines,
      couponCode: 'primeira',
      now: NOW
    })
    expect(a.total).toBe('100.00')
    expect(a.hints[0].kind).toBe('COUPON_NOT_FIRST_PURCHASE')
    expect(anon.hasConfirmedSale).not.toHaveBeenCalled()
    const fresh = make([r], { confirmedSale: false })
    const f = await fresh.service.quoteCart({
      lines,
      couponCode: 'primeira',
      customerId: CUST,
      now: NOW
    })
    expect(f.total).toBe('90.00')
  })

  it('só um cupom vale: o segundo código informado nem é consultado', async () => {
    const { service } = make([
      rule({ code: 'UM', params: { discountKind: 'AMOUNT', value: '5' } }),
      rule({
        id: 'r2222222-2222-4222-8222-222222222222' as UUID,
        code: 'DOIS',
        params: { discountKind: 'AMOUNT', value: '50' }
      })
    ])
    const q = await service.quoteCart({
      lines: [{ productModelId: A, quantity: 1 }],
      couponCode: 'um',
      now: NOW
    })
    expect(q.applied.map((a) => a.code)).toEqual(['UM'])
    expect(q.total).toBe('95.00')
  })

  it('usa o preço promocional do 2a como base e marca a linha promovida', async () => {
    const promo: PromotionCandidate = {
      promotionId: 'p1' as UUID,
      targetId: 't1' as UUID,
      kind: PromotionKind.FIXED_PRICE,
      value: '60.00',
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-31T00:00:00Z'),
      createdAt: new Date('2026-11-30T00:00:00Z'),
      productModelId: A,
      categoryId: null,
      unitLimit: 1,
      unitsConsumed: 0,
      reserved: 0
    }
    const { service } = make([rule({ excludePromoted: true })], {
      promos: [promo]
    })
    const q = await service.quoteCart({
      lines: [{ productModelId: A, quantity: 2 }],
      now: NOW
    })
    // 1 peça a 60 (promovida, fora do escopo) + 1 a 100 (10% = 10)
    expect(q.subtotal).toBe('160.00')
    expect(q.total).toBe('150.00')
    expect(q.lines.map((l) => l.discountCents)).toEqual([0, 1000])
  })

  it('regra malformada não derruba a cotação', async () => {
    const { service } = make([rule({ params: {} as never })])
    const q = await service.quoteCart({
      lines: [{ productModelId: A, quantity: 1 }],
      now: NOW
    })
    expect(q.total).toBe('100.00')
  })

  it('carrinho vazio ou indisponível não consulta regras', async () => {
    const { service, findActive } = make([rule()])
    const q = await service.quoteCart({
      lines: [
        {
          productModelId: 'ffffffff-ffff-4fff-8fff-ffffffffffff' as UUID,
          quantity: 1
        }
      ],
      now: NOW
    })
    expect(q.unavailable).toHaveLength(1)
    expect(q.total).toBe('0.00')
    expect(findActive).not.toHaveBeenCalled()
  })

  it('exclude: as reservas do próprio pedido da cliente não contam contra o reenvio', async () => {
    const { service, findCandidates } = make([])
    const exclude = {
      customerId: CUST,
      since: new Date(NOW.getTime() - 60_000)
    }
    await service.quoteCart({
      lines: [{ productModelId: A, quantity: 1 }],
      customerId: CUST,
      exclude,
      now: NOW
    })
    expect(findCandidates.mock.calls[0]).toEqual(
      expect.arrayContaining([exclude])
    )
  })
})
