import { Currency } from '@/shared/common/value-object/currency.vo'
import { Unit } from '@/shared/common/value-object/unit.vo'
import { UUID } from 'crypto'

export class ResolvedProductEntry {
  constructor(
    public readonly modelId: UUID,
    public readonly modelCode: string,
    public readonly categoryCode: string,
    public readonly quantity: Unit,
    public readonly unitCost: Currency,
    public readonly salePrice: Currency
  ) {}

  /** Trecho da tag que define a numeração. */
  get codes(): string {
    return `${this.categoryCode}-${this.modelCode}`
  }
}
