import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { UUID } from 'crypto'
import { ModelSupplierComparisonDto } from '@/modules/specs/application/dto/specs-comparison.dto'
import { summarizeConference } from '@/modules/specs/application/use-cases/summarize-conference'
import { ItemConferenceQueryRepository } from '@/modules/specs/domain/repositories/item-conference.repository'

@Injectable()
export class GetModelSupplierComparisonUseCase {
  constructor(
    @Inject('ItemConferenceQueryRepository')
    private readonly repository: ItemConferenceQueryRepository
  ) {}

  /** Fornecedores do modelo lado a lado: combinado vigente + o que veio (itens conferidos). */
  async execute(modelId: UUID): Promise<ModelSupplierComparisonDto[]> {
    const suppliers = await this.repository.findModelSuppliers(modelId)
    if (suppliers === null) {
      throw new NotFoundException('Modelo não encontrado.')
    }
    const conferred = await this.repository.findConferredItems(modelId)
    return suppliers.map((s) => {
      const summary = summarizeConference(
        conferred
          .filter((c) => c.supplierId === s.supplierId)
          .map((c) => c.item)
      )
      return {
        supplierId: s.supplierId,
        supplierName: s.supplierName,
        agreedWeightG: s.agreedWeightG,
        agreedPlatingMilesimos: s.agreedPlatingMilesimos,
        agreedBaseMetal: s.agreedBaseMetal,
        avgMeasuredWeightG: summary.avgMeasuredWeightG,
        weightDeviationPct: summary.avgWeightDeviationPct,
        avgAbsWeightDeviationPct: summary.avgAbsWeightDeviationPct,
        itemsConferred: summary.itemsConferred,
        itemsOutOfSpec: summary.itemsOutOfSpec,
        outOfSpecOccurrences: s.outOfSpecOccurrences
      }
    })
  }
}
