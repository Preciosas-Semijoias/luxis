import { UUID } from 'crypto'

/**
 * Alvo da promoção: um modelo, uma categoria ou o catálogo todo (ambos nulos).
 * `value` é o preço fixo ou o percentual, conforme o tipo; `unitLimit` nulo =
 * sem limite (só por modelo).
 */
export class PromotionTarget {
  constructor(
    public readonly id: UUID,
    public readonly promotionId: UUID,
    public readonly productModelId: UUID | null,
    public readonly categoryId: UUID | null,
    public readonly value: string,
    public readonly unitLimit: number | null,
    public readonly unitsConsumed: number
  ) {}
}
