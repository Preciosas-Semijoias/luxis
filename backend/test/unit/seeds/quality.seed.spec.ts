import {
  buildQualityPlan,
  summarizeQualityPlan
} from '@/shared/infra/database/seeds/quality.seed'
import {
  buildSpecsPlan,
  summarizeSpecsPlan
} from '@/shared/infra/database/seeds/specs.seed'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { QualityReason } from '@/modules/quality/domain/enums/quality-reason.enum'
import { QualityOrigin } from '@/modules/quality/domain/enums/quality-origin.enum'
import { SUPPLIER_OVERDUE_DAYS } from '@/modules/quality/domain/services/supplier-overdue'

describe('plano do seed de qualidade (parte 2)', () => {
  const plan = buildQualityPlan()
  const summary = summarizeQualityPlan(plan)

  it('há ocorrência OPEN, CLOSED e CANCELLED', () => {
    expect(summary.occurrences.OPEN).toBeGreaterThan(0)
    expect(summary.occurrences.CLOSED).toBeGreaterThan(0)
    expect(summary.occurrences.CANCELLED).toBeGreaterThan(0)
  })

  it('há um de cada desfecho, com rebanho com custo e reembolso parcial', () => {
    for (const outcome of Object.values(QualityOutcome)) {
      expect(summary.outcomes[outcome]).toBeGreaterThan(0)
    }
    expect(summary.rebathWithCost).toBeGreaterThan(0)
    expect(summary.partialRefund).toBeGreaterThan(0)
  })

  it('há remessa SENT atrasada (mais de 30 dias) e CLOSED com pendentes', () => {
    expect(summary.sentOverdue).toBeGreaterThan(0)
    expect(summary.closedWithPending).toBeGreaterThan(0)
    expect(summary.maxSentDaysAgo).toBeGreaterThan(SUPPLIER_OVERDUE_DAYS)
  })

  it('há remessa OPEN (em montagem), SENT recente e reenvio de pendentes', () => {
    expect(summary.dispatches.OPEN).toBeGreaterThan(0)
    expect(summary.dispatches.SENT).toBeGreaterThan(1)
    expect(summary.carried).toBeGreaterThan(0)
  })

  it('motivos e origens variados; OTHER traz texto', () => {
    // OUT_OF_SPEC nasce da conferência (parte 2b): o plano de qualidade cobre
    // os outros motivos e o seed de especificações cobre OUT_OF_SPEC; juntos,
    // todo motivo aparece em algum seed.
    expect(summary.reasons).not.toContain(QualityReason.OUT_OF_SPEC)
    expect(
      new Set([
        ...summary.reasons,
        ...summarizeSpecsPlan(buildSpecsPlan()).reasons
      ])
    ).toEqual(new Set(Object.values(QualityReason)))
    expect(new Set(summary.origins)).toEqual(
      new Set(Object.values(QualityOrigin))
    )
    expect(summary.otherWithoutNote).toBe(0)
  })

  it('ao menos um fornecedor curado fica sem ocorrências', () => {
    expect(summary.suppliersUsed.length).toBeLessThan(3)
  })

  it('reenvio só carrega item pendente de remessa já encerrada e anterior', () => {
    const seen = new Map<string, number>()
    for (const d of plan.dispatches) {
      for (const item of d.items) {
        if ('carryFrom' in item) {
          const source = plan.dispatches.find((x) => x.key === item.carryFrom)
          expect(source?.status).toBe('CLOSED')
          expect(seen.has(item.carryFrom)).toBe(true)
          expect(source?.supplier).toBe(d.supplier)
          expect(source?.items[item.index]).toMatchObject({ resolution: null })
        }
      }
      seen.set(d.key, d.supplier)
    }
  })
})
