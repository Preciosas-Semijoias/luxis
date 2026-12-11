import { UUID } from 'crypto'
import {
  CartRuleKind,
  CartRuleParams,
  CartRuleScope
} from '@/modules/cart-rule/domain/cart-rule.types'

/** Regra de carrinho: vigência `[startsAt, endsAt)`; `endedAt` = encerrada à mão. */
export class CartRule {
  constructor(
    public readonly id: UUID,
    public readonly name: string,
    public readonly kind: CartRuleKind,
    public readonly code: string | null,
    public readonly startsAt: Date,
    public readonly endsAt: Date,
    public readonly endedAt: Date | null,
    public readonly scope: CartRuleScope,
    public readonly excludePromoted: boolean,
    public readonly stackable: boolean,
    public readonly priority: number,
    public readonly maxUses: number | null,
    public readonly usesConsumed: number,
    public readonly perCustomerUses: number | null,
    public readonly firstPurchaseOnly: boolean,
    public readonly minOrderTotal: string | null,
    public readonly minItems: number | null,
    public readonly params: CartRuleParams,
    public readonly createdBy: UUID,
    public readonly createdAt: Date
  ) {}
}
