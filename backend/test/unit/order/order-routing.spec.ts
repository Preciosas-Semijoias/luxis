import {
  pickResellerByCoverage,
  RouteCandidate
} from '@/modules/order/domain/services/order-routing'

const cand = (
  id: string,
  distanceKm: number,
  coverage: number,
  lastOrderAt: Date | null = null
): RouteCandidate => ({
  id,
  distanceKm,
  lastOrderAt,
  phone: '11987654321',
  coverage
})

describe('pickResellerByCoverage', () => {
  it('entre candidatas, vence a de maior cobertura mesmo estando mais longe', () => {
    const r = pickResellerByCoverage(
      [cand('perto', 2, 1), cand('longe', 25, 3)],
      1
    )
    expect(r?.candidate.id).toBe('longe')
  })

  it('empate de cobertura cai na mais próxima dentro da faixa e depois no rodízio (lastOrderAt nulo primeiro)', () => {
    const near = pickResellerByCoverage(
      [cand('a', 10, 2), cand('b', 3, 2), cand('c', 1, 1)],
      1
    )
    expect(near?.candidate.id).toBe('b')
    const rr = pickResellerByCoverage(
      [
        cand('a', 5, 2, new Date('2026-12-01')),
        cand('b', 5.5, 2, null),
        cand('c', 1, 1)
      ],
      1
    )
    expect(rr?.candidate.id).toBe('b')
  })

  it('sem candidatas devolve null', () => {
    expect(pickResellerByCoverage([], 1)).toBeNull()
  })
})
