import { DataSource } from 'typeorm'
import {
  buildPromotionSample,
  seedPromotions
} from '@/shared/infra/database/seeds/promotion.seed'

describe('amostra de promoções do seed', () => {
  const sample = buildPromotionSample()

  it('cobre ativa com limite, agendada, encerrada e percentual em categoria', () => {
    const active = sample.filter(
      (s) => s.startOffsetDays < 0 && s.endOffsetDays > 0
    )
    expect(
      active.some((s) => s.kind === 'FIXED_PRICE' && s.unitLimit && s.model)
    ).toBe(true)
    expect(sample.some((s) => s.startOffsetDays > 0)).toBe(true)
    expect(sample.some((s) => s.endOffsetDays < 0)).toBe(true)
    expect(
      sample.some((s) => s.kind === 'PERCENT_OFF' && s.category && !s.unitLimit)
    ).toBe(true)
  })

  it('respeita as regras do banco: preço fixo só por modelo, janela positiva, limite só por modelo', () => {
    for (const s of sample) {
      expect(s.endOffsetDays).toBeGreaterThan(s.startOffsetDays)
      if (s.kind === 'FIXED_PRICE') {
        expect(s.model).toBeTruthy()
        expect(s.fixedFraction).toBeLessThan(1)
      } else {
        expect(s.percent).toBeGreaterThan(0)
        expect(s.percent).toBeLessThanOrEqual(100)
      }
      if (s.unitLimit) expect(s.model).toBeTruthy()
    }
  })

  it('nomes únicos (a idempotência acha pelo nome)', () => {
    expect(new Set(sample.map((s) => s.name)).size).toBe(sample.length)
  })

  it('sem administradora não grava nada', async () => {
    const query = jest.fn().mockResolvedValue([])
    const out = await seedPromotions({ query } as unknown as DataSource)
    expect(out.promotions).toBe(0)
    expect(out.skipped).toBeTruthy()
    expect(query).toHaveBeenCalledTimes(1)
  })
})
