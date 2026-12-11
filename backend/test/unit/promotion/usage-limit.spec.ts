import { remainingUnits } from '@/shared/infra/persistence/typeorm/usage-limit'

describe('remainingUnits', () => {
  it('sem limite devolve null', () => {
    expect(remainingUnits(null, 10, 3)).toBeNull()
  })

  it('limite menos consumidas menos reservadas', () => {
    expect(remainingUnits(10, 3, 2)).toBe(5)
    expect(remainingUnits(10, 0, 0)).toBe(10)
  })

  it('nunca fica negativo', () => {
    expect(remainingUnits(10, 8, 5)).toBe(0)
    expect(remainingUnits(0, 0, 0)).toBe(0)
    expect(remainingUnits(5, 9, 0)).toBe(0)
  })
})
