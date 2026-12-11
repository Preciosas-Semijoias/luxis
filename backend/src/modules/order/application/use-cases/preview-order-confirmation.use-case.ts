import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { UUID } from 'crypto'
import {
  CART_RULE_REPOSITORY,
  CartRuleRepository
} from '@/modules/cart-rule/domain/repositories/cart-rule.repository'
import { toCents } from '@/modules/cart-rule/domain/services/money'
import {
  evaluateOrderRules,
  previewGate,
  type OrderRulesOutcome
} from '@/modules/order/domain/services/order-cart-rules'
import { Order } from '@/modules/order/domain/entities/order.entity'
import { OrderConfirmationPreviewDto } from '@/modules/order/application/dtos/order.dto'
import {
  ORDER_REPOSITORY,
  OrderRepository
} from '@/modules/order/domain/repositories/order.repository'
import {
  type ConfirmationLine,
  diffConfirmation,
  summarizeConfirmation
} from '@/modules/order/domain/services/order-confirmation'
import { PRICING_SERVICE } from '@/modules/pricing/domain/pricing.types'
import { PricingService } from '@/modules/pricing/application/services/pricing.service'
import {
  PROMOTION_REPOSITORY,
  PromotionRepository
} from '@/modules/promotion/domain/repositories/promotion.repository'
import { remainingUnits } from '@/shared/infra/persistence/typeorm/usage-limit'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

@Injectable()
export class PreviewOrderConfirmationUseCase {
  constructor(
    @Inject(ORDER_REPOSITORY)
    private readonly orders: OrderRepository,
    @Inject(PRICING_SERVICE)
    private readonly pricing: PricingService,
    @Inject(PROMOTION_REPOSITORY)
    private readonly promotions: PromotionRepository,
    @Inject(CART_RULE_REPOSITORY)
    private readonly cartRules: CartRuleRepository
  ) {}

  /**
   * Compara, por item, o preço do pedido com o atual do modelo (mesmo modelo
   * arquivado). Pedido de outra revendedora ou inexistente: o MESMO 404 do
   * detalhe. Pedido migrado nunca marca mudança.
   *
   * Item de promoção: decide como a confirmação, mas SEM consumir. `restam` =
   * limite − consumido (reserva de pedido aberto não trava nada: o
   * `consume` real só confere consumido + unidades <= limite). Itens do mesmo
   * alvo abatem do mesmo saldo, na ordem do pedido. Cabe → o preço do pedido segue valendo;
   * não cabe → preço base atual e `limitExhausted`.
   *
   * Regras de carrinho: recalcula as regras gravadas no pedido sobre as peças
   * que saem (quantidade − retiradas) com o preço desta confirmação, sem
   * consumir nada e sem contar reservas alheias. Regra que não fecha mais ou
   * cujo limite já esgotou entra em `ruleLost` e o desconto sai do total.
   */
  async execute(
    user: UserPayload,
    id: string
  ): Promise<OrderConfirmationPreviewDto> {
    const detail = await this.orders.findDetail(id)
    if (
      !detail ||
      (user.role === Role.RESELLER && detail.order.resellerId !== user.id)
    ) {
      throw new NotFoundException('Order not found')
    }
    const { order } = detail
    const current = await this.pricing.currentPrices([
      ...new Set(order.items.map((i) => i.productModelId as UUID))
    ])
    const state = await this.promotionStates(order)
    const items = order.items.map((i) => ({
      id: i.id,
      productModelId: i.productModelId,
      name: detail.itemNames[i.productModelId] ?? '',
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      promotionState: state.get(i.id),
      orderDiscount: i.discount
    }))
    let lines = diffConfirmation(items, current, order.migrated)
    const outcome = await this.recomputeRules(order, lines, state)
    if (outcome) {
      lines = diffConfirmation(
        items.map((i) => ({
          ...i,
          discountCents: outcome.discountByItem.get(i.id) ?? 0
        })),
        current,
        order.migrated
      )
    }
    const summary = summarizeConfirmation(lines)
    return {
      lines,
      ...summary,
      changed: summary.changed || (outcome?.lost.length ?? 0) > 0,
      appliedRules: (outcome?.applied ?? []).map((a) => ({
        code: a.rule.code,
        name: a.rule.name,
        discount: (a.discountCents / 100).toFixed(2)
      })),
      ruleLost: (outcome?.lost ?? []).map((l) => ({
        code: l.code,
        name: l.name,
        kind: l.kind
      }))
    }
  }

  private async recomputeRules(
    order: Order,
    lines: ConfirmationLine[],
    state: Map<string, 'KEPT' | 'EXHAUSTED'>
  ): Promise<OrderRulesOutcome | null> {
    if (order.appliedRules.length === 0) return null
    const ruleIds = order.appliedRules.flatMap((r) =>
      r.ruleId ? [r.ruleId] : []
    )
    const [rules, categories] = await Promise.all([
      this.cartRules.findByIds(ruleIds, order.customerId),
      this.orders.findModelCategories([
        ...new Set(order.items.map((i) => i.productModelId))
      ])
    ])
    const priceOf = new Map(lines.map((l) => [l.itemId, l.currentUnitPrice]))
    return evaluateOrderRules({
      lines: order.items
        .filter((i) => i.quantity - i.retiredQuantity > 0)
        .map((i) => ({
          itemId: i.id,
          productModelId: i.productModelId,
          categoryId: categories.get(i.productModelId) as UUID,
          units: i.quantity - i.retiredQuantity,
          unitCents: toCents(priceOf.get(i.id) ?? i.unitPrice),
          promoted: i.promotionId !== null && state.get(i.id) !== 'EXHAUSTED'
        })),
      stored: order.appliedRules,
      rules,
      customerId: order.customerId,
      gate: previewGate
    })
  }

  private async promotionStates(
    order: Order
  ): Promise<Map<string, 'KEPT' | 'EXHAUSTED'>> {
    const states = new Map<string, 'KEPT' | 'EXHAUSTED'>()
    const targetIds = [
      ...new Set(
        order.items.flatMap((i) =>
          i.promotionTargetId ? [i.promotionTargetId] : []
        )
      )
    ]
    if (targetIds.length === 0) return states
    const usage = await this.promotions.findTargetUsage(targetIds)
    const left = new Map<string, number | null>(
      usage.map((u) => [
        u.targetId,
        remainingUnits(u.unitLimit, u.unitsConsumed, 0)
      ])
    )
    for (const item of order.items) {
      if (!item.promotionTargetId) continue
      const units = item.quantity - item.retiredQuantity
      const remaining = left.get(item.promotionTargetId) ?? null
      if (remaining === null || units <= 0) {
        states.set(item.id, 'KEPT')
      } else if (units <= remaining) {
        states.set(item.id, 'KEPT')
        left.set(item.promotionTargetId, remaining - units)
      } else {
        states.set(item.id, 'EXHAUSTED')
      }
    }
    return states
  }
}
