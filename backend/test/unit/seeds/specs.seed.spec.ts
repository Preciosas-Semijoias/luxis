import {
  buildSpecsPlan,
  summarizeSpecsPlan
} from '@/shared/infra/database/seeds/specs.seed'
import { evaluateItemSpec } from '@/modules/specs/domain/services/evaluate-item-spec'

describe('plano do seed de especificações (parte 2b)', () => {
  const plan = buildSpecsPlan()
  const summary = summarizeSpecsPlan(plan)

  it('cobre WITHIN, OUT (um por motivo) e NOT_CONFERRED', () => {
    expect(summary.status.WITHIN).toBeGreaterThan(0)
    expect(summary.status.OUT).toBeGreaterThanOrEqual(3)
    expect(summary.status.NOT_CONFERRED).toBeGreaterThan(0)
    expect(new Set(summary.outReasons)).toEqual(
      new Set(['weight', 'plating', 'metal'])
    )
  })

  it('o mesmo modelo tem dois fornecedores com combinado diferente', () => {
    expect(summary.sharedModelSuppliers).toBe(2)
    expect(summary.sharedModelAgreedDiffers).toBe(true)
  })

  it('há peça com peso próprio e ocorrência fora do combinado pedida', () => {
    expect(summary.pieceWeights).toBeGreaterThan(0)
    expect(summary.outOfSpecOpens).toBeGreaterThan(0)
  })

  it('o resultado esperado de cada item sem peso por peça bate com a avaliação de domínio', () => {
    for (const item of plan.items) {
      if (item.pieceWeights) continue
      const result = evaluateItemSpec({
        agreedWeightG: item.agreed.weightG ?? null,
        agreedPlatingMilesimos: item.agreed.platingMilesimos ?? null,
        agreedBaseMetal: item.agreed.baseMetal ?? null,
        tolerancePct: item.agreed.tolerancePct ?? 5,
        effectiveAvgWeightG: item.arrival?.measuredAvgWeightG ?? null,
        declaredPlatingMilesimos:
          item.arrival?.declaredPlatingMilesimos ?? null,
        declaredBaseMetal: item.arrival?.declaredBaseMetal ?? null
      })
      expect({ key: item.key, status: result.status }).toEqual({
        key: item.key,
        status: item.expect.status
      })
    }
  })

  it('fora do combinado pedido só em item OUT', () => {
    for (const item of plan.items) {
      if (item.openOutOfSpec) expect(item.expect.status).toBe('OUT')
    }
  })
})
