import {
  allocateDiscount,
  splitAcrossUnits
} from '@/modules/cart-rule/domain/services/allocate-discount'

const sum = (a: number[]) => a.reduce((s, n) => s + n, 0)

describe('allocateDiscount', () => {
  it('rateia proporcional e põe o resto na primeira linha (maior, menor índice)', () => {
    const r = allocateDiscount([10000, 5000, 5000], 1001)
    expect(sum(r)).toBe(1001)
    expect(r).toEqual([501, 250, 250])
  })

  it('resto vai para a linha de maior valor', () => {
    const r = allocateDiscount([1000, 3000, 2000], 1001)
    expect(sum(r)).toBe(1001)
    expect(r).toEqual([166, 502, 333])
  })

  it('empate de maior valor: menor índice', () => {
    expect(allocateDiscount([100, 100, 100], 100)).toEqual([34, 33, 33])
  })

  it('desconto maior que a soma é limitado à soma', () => {
    expect(allocateDiscount([300, 200], 9999)).toEqual([300, 200])
  })

  it('nenhuma linha passa do próprio valor mesmo com resto grande', () => {
    const r = allocateDiscount([3, 3, 3], 8)
    expect(sum(r)).toBe(8)
    r.forEach((c) => expect(c).toBeLessThanOrEqual(3))
  })

  it('desconto zero, lista vazia e linhas zeradas', () => {
    expect(allocateDiscount([100, 200], 0)).toEqual([0, 0])
    expect(allocateDiscount([], 50)).toEqual([])
    expect(allocateDiscount([0, 0], 50)).toEqual([0, 0])
    expect(allocateDiscount([0, 500], 100)).toEqual([0, 100])
  })

  it('uma linha recebe tudo', () => {
    expect(allocateDiscount([12345], 999)).toEqual([999])
  })

  it('recusa entradas que não são centavos inteiros', () => {
    expect(() => allocateDiscount([10.5], 1)).toThrow()
    expect(() => allocateDiscount([100], 1.5)).toThrow()
    expect(() => allocateDiscount([-1], 1)).toThrow()
    expect(() => allocateDiscount([100], -1)).toThrow()
  })

  it('propriedade (semente fixa): soma exata, nunca acima da linha, determinístico', () => {
    let seed = 20261206
    const rnd = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return (seed >>> 8) % n
    }
    for (let i = 0; i < 5000; i++) {
      const n = 1 + rnd(8)
      const totals = Array.from({ length: n }, () =>
        rnd(4) === 0 ? 0 : rnd(2_000_000)
      )
      const total = sum(totals)
      const discount = rnd(Math.floor(total * 1.3) + 5)
      const r = allocateDiscount(totals, discount)
      expect(r).toHaveLength(n)
      expect(sum(r)).toBe(Math.min(discount, total))
      r.forEach((c, k) => {
        expect(Number.isInteger(c)).toBe(true)
        expect(c).toBeGreaterThanOrEqual(0)
        expect(c).toBeLessThanOrEqual(totals[k])
      })
      expect(allocateDiscount(totals, discount)).toEqual(r)
      // proporcionalidade: cada parte fica a no máximo `n - 1` centavos da proporção exata
      const target = Math.min(discount, total)
      if (total > 0)
        r.forEach((c, k) =>
          expect(
            Math.abs(c - (totals[k] * target) / total)
          ).toBeLessThanOrEqual(n - 1)
        )
    }
  })
})

describe('splitAcrossUnits', () => {
  it('resto nas primeiras unidades', () => {
    expect(splitAcrossUnits(1001, 3)).toEqual([334, 334, 333])
  })
  it('divisão exata e unidade única', () => {
    expect(splitAcrossUnits(900, 3)).toEqual([300, 300, 300])
    expect(splitAcrossUnits(77, 1)).toEqual([77])
  })
  it('desconto menor que a quantidade', () => {
    expect(splitAcrossUnits(2, 5)).toEqual([1, 1, 0, 0, 0])
    expect(splitAcrossUnits(0, 2)).toEqual([0, 0])
  })
  it('recusa quantidade inválida', () => {
    expect(() => splitAcrossUnits(10, 0)).toThrow()
    expect(() => splitAcrossUnits(10, 1.5)).toThrow()
  })
  it('propriedade: soma exata e diferença máxima de 1 centavo', () => {
    let seed = 7
    const rnd = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed % n
    }
    for (let i = 0; i < 3000; i++) {
      const q = 1 + rnd(20)
      const d = rnd(100000)
      const r = splitAcrossUnits(d, q)
      expect(sum(r)).toBe(d)
      expect(Math.max(...r) - Math.min(...r)).toBeLessThanOrEqual(1)
      expect([...r].sort((a, b) => b - a)).toEqual(r)
    }
  })
})
