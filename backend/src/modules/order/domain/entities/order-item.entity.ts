import { UUID } from 'crypto'
import { OrderItemAvailability } from '@/modules/order/domain/enums/order-item-availability.enum'

/**
 * Item do pedido: modelo, quantidade e preço unitário gravado pelo servidor.
 * O mesmo modelo pode aparecer em dois itens (promocional e preço normal).
 */
export class OrderItem {
  constructor(
    public readonly id: UUID,
    public readonly productModelId: UUID,
    public readonly quantity: number,
    public readonly unitPrice: string,
    public readonly availability: OrderItemAvailability,
    public readonly retiredQuantity: number,
    /** Preço do modelo sem promoção no pedido; null em pedido antigo sem backfill. */
    public readonly basePrice: string | null,
    public readonly promotionId: UUID | null,
    public readonly promotionTargetId: UUID | null,
    /** Desconto das regras de carrinho nesta linha (todas somadas), com 2 casas. */
    public readonly discount: string = '0.00',
    /** Desconto da venda nesta linha (só peças vendidas), gravado na confirmação; nulo antes dela. */
    public readonly confirmedDiscount: string | null = null
  ) {}
}
