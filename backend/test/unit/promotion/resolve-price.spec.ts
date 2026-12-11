import type { UUID } from 'crypto'
import {
  PromotionKind,
  type PromotionCandidate
} from '@/modules/promotion/domain/promotion.types'
import { resolvePrice } from '@/modules/promotion/domain/services/resolve-price'

const M = 'm1' as UUID
const C = 'c1' as UUID
const now = new Date('2026-06-15T12:00:00Z')

function cand(o: Partial<PromotionCandidate> = {}): PromotionCandidate {
  return {
    promotionId: 'p1' as UUID,
    targetId: 't1' as UUID,
    kind: PromotionKind.FIXED_PRICE,
    value: '160.00',
    startsAt: new Date('2026-06-01T00:00:00Z'),
    endsAt: new Date('2026-07-01T00:00:00Z'),
    createdAt: new Date('2026-05-01T00:00:00Z'),
    productModelId: null,
    categoryId: null,
    unitLimit: null,
    unitsConsumed: 0,
    reserved: 0,
    ...o
  }
}

const run = (basePrice: string, candidates: PromotionCandidate[], n = now) =>
  resolvePrice({ modelId: M, categoryId: C, basePrice, candidates, now: n })

describe('resolvePrice', () => {
  it('preço fixo 160 sobre base 240', () => {
    const r = run('240.00', [cand()])
    expect(r.unitPrice).toBe('160.00')
    expect(r.basePrice).toBe('240.00')
    expect(r.promotionId).toBe('p1')
    expect(r.targetId).toBe('t1')
    expect(r.endsAt).toEqual(new Date('2026-07-01T00:00:00Z'))
    expect(r.remaining).toBeNull()
  })
  it('percentual 33,33% de 100 -> 66.67 (desconto arredondado para baixo)', () => {
    const r = run('100.00', [
      cand({ kind: PromotionKind.PERCENT_OFF, value: '33.33' })
    ])
    expect(r.unitPrice).toBe('66.67')
  })
  it('preço fixo >= base não vale', () => {
    expect(run('100.00', [cand({ value: '100.00' })]).promotionId).toBeNull()
    expect(run('100.00', [cand({ value: '120.00' })]).promotionId).toBeNull()
  })
  it('percentual 100 não vale (preço 0)', () => {
    const r = run('100.00', [
      cand({ kind: PromotionKind.PERCENT_OFF, value: '100' })
    ])
    expect(r.promotionId).toBeNull()
    expect(r.unitPrice).toBe('100.00')
  })
  it('antes de startsAt e em endsAt: sem promoção; em startsAt vale', () => {
    expect(
      run('240.00', [cand()], new Date('2026-05-31T23:59:59Z')).promotionId
    ).toBeNull()
    expect(
      run('240.00', [cand()], new Date('2026-07-01T00:00:00Z')).promotionId
    ).toBeNull()
    expect(
      run('240.00', [cand()], new Date('2026-06-01T00:00:00Z')).promotionId
    ).toBe('p1')
  })
  it('duas ativas: vence o menor preço final', () => {
    const r = run('240.00', [
      cand({ promotionId: 'a' as UUID, value: '160.00' }),
      cand({ promotionId: 'b' as UUID, value: '150.00' })
    ])
    expect(r.promotionId).toBe('b')
    expect(r.unitPrice).toBe('150.00')
  })
  it('empate: createdAt mais antigo', () => {
    const r = run('240.00', [
      cand({
        promotionId: 'novo' as UUID,
        createdAt: new Date('2026-05-10T00:00:00Z')
      }),
      cand({
        promotionId: 'velho' as UUID,
        createdAt: new Date('2026-05-02T00:00:00Z')
      })
    ])
    expect(r.promotionId).toBe('velho')
  })
  it('alvo de outro modelo ou outra categoria é ignorado; do modelo/categoria certos vale', () => {
    expect(
      run('240.00', [cand({ productModelId: 'x' as UUID })]).promotionId
    ).toBeNull()
    expect(
      run('240.00', [cand({ categoryId: 'y' as UUID })]).promotionId
    ).toBeNull()
    expect(run('240.00', [cand({ productModelId: M })]).promotionId).toBe('p1')
    expect(run('240.00', [cand({ categoryId: C })]).promotionId).toBe('p1')
  })
  it('catálogo todo vale', () => {
    expect(
      run('240.00', [cand({ productModelId: null, categoryId: null })])
        .promotionId
    ).toBe('p1')
  })
  it('limite esgotado é ignorado', () => {
    const r = run('240.00', [
      cand({ unitLimit: 5, unitsConsumed: 3, reserved: 2 })
    ])
    expect(r.promotionId).toBeNull()
  })
  it('reservas acima do limite: sem promoção e remaining nunca negativo', () => {
    const r = run('240.00', [
      cand({ unitLimit: 4, unitsConsumed: 3, reserved: 9 })
    ])
    expect(r.promotionId).toBeNull()
    expect(r.remaining).toBeNull()
  })

  it('remaining = remainingUnits', () => {
    const r = run('240.00', [
      cand({ unitLimit: 10, unitsConsumed: 3, reserved: 2 })
    ])
    expect(r.remaining).toBe(5)
  })
  it('sem candidatos: preço base', () => {
    const r = run('240.00', [])
    expect(r).toEqual({
      unitPrice: '240.00',
      basePrice: '240.00',
      promotionId: null,
      targetId: null,
      endsAt: null,
      remaining: null
    })
  })
})
