import { DataSource } from 'typeorm'
import {
  buildCartRuleSample,
  seedCartRules
} from '@/shared/infra/database/seeds/cart-rule.seed'

describe('amostra de regras de carrinho do seed', () => {
  const sample = buildCartRuleSample()

  it('cobre cupom limitado ativo, faixas, X leve Y, combo, primeira compra, encerrada e agendada', () => {
    const active = (s: { startOffsetDays: number; endOffsetDays: number }) =>
      s.startOffsetDays < 0 && s.endOffsetDays > 0
    expect(
      sample.some((s) => active(s) && s.code && s.maxUses && s.perCustomerUses)
    ).toBe(true)
    expect(
      sample.some(
        (s) =>
          active(s) &&
          !s.code &&
          Array.isArray((s.params as { tiers?: unknown[] }).tiers)
      )
    ).toBe(true)
    expect(sample.some((s) => active(s) && s.kind === 'BUY_X_GET_Y')).toBe(true)
    expect(
      sample.some(
        (s) => active(s) && s.kind === 'BUNDLE' && s.bundleModels?.length === 2
      )
    ).toBe(true)
    expect(sample.some((s) => s.firstPurchaseOnly && s.code)).toBe(true)
    expect(sample.some((s) => s.endOffsetDays < 0)).toBe(true)
    expect(sample.some((s) => s.startOffsetDays > 0 && s.code)).toBe(true)
  })

  it('janela positiva, combo abaixo da soma e nomes e códigos únicos', () => {
    for (const s of sample) {
      expect(s.endOffsetDays).toBeGreaterThan(s.startOffsetDays)
      if (s.kind === 'BUNDLE') expect(s.bundleFraction).toBeLessThan(1)
    }
    expect(new Set(sample.map((s) => s.name)).size).toBe(sample.length)
    const codes = sample.flatMap((s) => (s.code ? [s.code] : []))
    expect(new Set(codes).size).toBe(codes.length)
  })

  it('sem administradora não grava nada', async () => {
    const query = jest.fn().mockResolvedValue([])
    const out = await seedCartRules({ query } as unknown as DataSource)
    expect(out.rules).toBe(0)
    expect(out.skipped).toBeTruthy()
    expect(query).toHaveBeenCalledTimes(1)
  })
})
