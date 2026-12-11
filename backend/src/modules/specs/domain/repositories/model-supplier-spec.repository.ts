import { UUID } from 'crypto'
import { BaseMetal } from '@/modules/specs/domain/enums/base-metal.enum'

export interface ModelSupplierSpecInput {
  agreedWeightG?: number | null
  agreedPlatingMilesimos?: number | null
  agreedBaseMetal?: BaseMetal | null
  weightTolerancePct?: number | null
}

export interface ModelSupplierSpecRow {
  id: UUID
  modelId: UUID
  supplierId: UUID
  supplierName: string
  agreedWeightG: number | null
  agreedPlatingMilesimos: number | null
  agreedBaseMetal: BaseMetal | null
  weightTolerancePct: number
}

export interface ModelSupplierSpecRepository {
  list(modelId: UUID): Promise<ModelSupplierSpecRow[]>
  /** Cria ou atualiza o par (modelo, fornecedor); omitido mantém. 404 se modelo ou fornecedor não existem. */
  upsert(
    modelId: UUID,
    supplierId: UUID,
    input: ModelSupplierSpecInput
  ): Promise<ModelSupplierSpecRow>
  /** 404 se o par não tem combinado. */
  remove(modelId: UUID, supplierId: UUID): Promise<void>
}
