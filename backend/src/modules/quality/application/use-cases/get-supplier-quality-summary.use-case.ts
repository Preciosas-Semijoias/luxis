import { Inject, Injectable } from '@nestjs/common'
import { SupplierQualityDto } from '@/modules/quality/application/dtos/supplier-quality.dto'
import { OccurrenceStatus } from '@/modules/quality/domain/enums/occurrence-status.enum'
import { QualityOutcome } from '@/modules/quality/domain/enums/quality-outcome.enum'
import { SupplierQualityQueryRepository } from '@/modules/quality/domain/repositories/supplier-quality.repository'
import { summarizeConference } from '@/modules/specs/application/use-cases/summarize-conference'
import { ItemConferenceQueryRepository } from '@/modules/specs/domain/repositories/item-conference.repository'
import { occurrenceCost } from '@/modules/quality/domain/services/occurrence-cost'

const round2 = (value: number): number => Math.round(value * 100) / 100

@Injectable()
export class GetSupplierQualitySummaryUseCase {
  constructor(
    @Inject('SupplierQualityQueryRepository')
    private readonly repository: SupplierQualityQueryRepository,
    @Inject('ItemConferenceQueryRepository')
    private readonly conference: ItemConferenceQueryRepository
  ) {}

  /**
   * Resumo por fornecedor (o do lote da peça); fornecedor sem ocorrência não
   * entra. Demora média: só ocorrências fechadas que tiveram envio; a perda
   * direta sem remessa não tem "ida" e fica fora da média. Colunas da
   * conferência (2b) vêm de `summarizeConference` (que chama `evaluateItemSpec`);
   * fornecedor com item conferido entra mesmo sem ocorrência.
   */
  async execute(): Promise<SupplierQualityDto[]> {
    const [rows, conferred] = await Promise.all([
      this.repository.findRows(),
      this.conference.findConferredItems()
    ])
    const bySupplier = new Map<
      string,
      { dto: SupplierQualityDto; days: number[]; cost: number }
    >()
    const entryFor = (supplierId: string, supplierName: string) => {
      let entry = bySupplier.get(supplierId)
      if (!entry) {
        entry = {
          dto: {
            supplierId: supplierId as SupplierQualityDto['supplierId'],
            supplierName,
            occurrences: 0,
            openCount: 0,
            overdueCount: 0,
            rebathedCount: 0,
            exchangedCount: 0,
            refundedCount: 0,
            lostCount: 0,
            averageDaysToResolve: null,
            totalCost: 0,
            itemsConferred: 0,
            itemsOutOfSpec: 0,
            avgWeightDeviationPct: null,
            avgAbsWeightDeviationPct: null
          },
          days: [],
          cost: 0
        }
        bySupplier.set(supplierId, entry)
      }
      return entry
    }
    for (const row of rows) {
      const entry = entryFor(row.supplierId, row.supplierName)
      const { dto } = entry
      dto.occurrences += 1
      entry.cost += occurrenceCost(row)
      if (row.status === OccurrenceStatus.OPEN) {
        dto.openCount += 1
        if (row.overdue) dto.overdueCount += 1
      } else if (row.status === OccurrenceStatus.CLOSED) {
        if (row.outcome === QualityOutcome.REBATHED) dto.rebathedCount += 1
        if (row.outcome === QualityOutcome.EXCHANGED) dto.exchangedCount += 1
        if (row.outcome === QualityOutcome.REFUNDED) dto.refundedCount += 1
        if (row.outcome === QualityOutcome.UNRESOLVED_LOSS) dto.lostCount += 1
        if (row.daysToResolve !== null) entry.days.push(row.daysToResolve)
      }
    }
    const itemsBySupplier = new Map<string, typeof conferred>()
    for (const c of conferred) {
      entryFor(c.supplierId, c.supplierName)
      itemsBySupplier.set(c.supplierId, [
        ...(itemsBySupplier.get(c.supplierId) ?? []),
        c
      ])
    }
    for (const [supplierId, items] of itemsBySupplier) {
      const summary = summarizeConference(items.map((i) => i.item))
      const { dto } = entryFor(supplierId, items[0].supplierName)
      dto.itemsConferred = summary.itemsConferred
      dto.itemsOutOfSpec = summary.itemsOutOfSpec
      dto.avgWeightDeviationPct = summary.avgWeightDeviationPct
      dto.avgAbsWeightDeviationPct = summary.avgAbsWeightDeviationPct
    }
    return [...bySupplier.values()]
      .map(({ dto, days, cost }) => ({
        ...dto,
        totalCost: round2(cost),
        averageDaysToResolve: days.length
          ? round2(days.reduce((a, b) => a + b, 0) / days.length)
          : null
      }))
      .sort((a, b) => a.supplierName.localeCompare(b.supplierName))
  }
}
